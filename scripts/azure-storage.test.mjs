import test from 'node:test'
import assert from 'node:assert/strict'
import {
  createStorageHandler,
  safePreferences,
} from '../src/background/azureStorage.js'
import { restrictAzureStorage } from '../src/lib/trustedStorage.js'
import { STORAGE_KEYS as K } from '../src/lib/storageKeys.js'
import { saveDemoToken } from '../src/lib/demoSession.js'
import { build } from 'vite'
import vm from 'node:vm'

const sender = {
  id: 'id',
  tab: { id: 1 },
  frameId: 0,
  url: 'https://www.instagram.com/p/1',
}
const entry = {
  id: 'one',
  verdict: 'neutral',
  snippet: 'public',
  date: 'today',
  thumbnailText: 'P',
  resultData: {
    verdict: 'neutral',
    confidence: 0,
    explanation: 'public',
    evidence: 'public',
    sources: [],
  },
}
function fixture(fail = false) {
  const values = {
    [K.HISTORY]: [],
    [K.AUTO_DETECT]: false,
    [K.SENSITIVITY]: 'high',
    privateToken: 'PRIVATE_CANARY',
  }
  const calls = []
  const storage = {
    local: {
      async setAccessLevel(options) {
        calls.push('local:restrict')
        assert.equal(options.accessLevel, 'TRUSTED_CONTEXTS')
        if (fail) throw Error('PRIVATE_CANARY')
      },
      async get(keys) {
        calls.push('get')
        return Object.fromEntries(
          (Array.isArray(keys) ? keys : [keys]).map((k) => [k, values[k]])
        )
      },
      async set(data) {
        calls.push('set')
        Object.assign(values, data)
      },
    },
    session: {
      async setAccessLevel(options) {
        calls.push('session:restrict')
        assert.equal(options.accessLevel, 'TRUSTED_CONTEXTS')
      },
      async set() {
        calls.push('token:set')
      },
    },
  }
  return { values, calls, storage, handle: createStorageHandler('id', storage) }
}
test('Azure storage: preferencias permitidas sin historial ni claves privadas', async () => {
  const f = fixture()
  const reply = await f.handle({ type: 'VERIFIKA_AZURE_PREFERENCES' }, sender)
  assert.deepEqual(reply, {
    ok: true,
    preferences: { [K.AUTO_DETECT]: false, [K.SENSITIVITY]: 'high' },
  })
  assert.deepEqual(f.calls.slice(0, 2), ['local:restrict', 'session:restrict'])
  assert.equal(JSON.stringify(reply).includes('PRIVATE_CANARY'), false)
})
for (const source of [
  { ...sender, id: 'other' },
  { ...sender, frameId: 1 },
  { ...sender, tab: undefined },
  { ...sender, url: 'https://instagram.com.evil.test' },
  { ...sender, url: 'http://instagram.com' },
  { ...sender, url: 'chrome-extension://id/popup.html' },
]) {
  test('Azure storage: rechaza origen ' + JSON.stringify(source), async () => {
    const f = fixture()
    assert.equal(
      (await f.handle({ type: 'VERIFIKA_AZURE_PREFERENCES' }, source)).ok,
      false
    )
    assert.equal(f.calls.length, 0)
  })
}
for (const message of [
  { type: 'get', key: 'privateToken' },
  { type: 'VERIFIKA_AZURE_PREFERENCES', key: 'privateToken' },
  { type: 'VERIFIKA_AZURE_HISTORY_APPEND', entry, key: 'privateToken' },
  {
    type: 'VERIFIKA_AZURE_HISTORY_APPEND',
    entry: { ...entry, token: 'private' },
  },
  {
    type: 'VERIFIKA_AZURE_HISTORY_APPEND',
    entry: { ...entry, resultData: { token: 'private' } },
  },
]) {
  test(
    'Azure storage: rechaza operacion o campos no permitidos ' +
      JSON.stringify(message),
    async () => {
      const f = fixture()
      assert.equal((await f.handle(message, sender)).ok, false)
      assert.equal(f.calls.length, 0)
    }
  )
}
test('Azure storage: append concurrente conserva historial limitado y no lo devuelve', async () => {
  const f = fixture()
  f.values[K.HISTORY] = Array.from({ length: 100 }, () => entry)
  const replies = await Promise.all(
    Array.from({ length: 3 }, (_, i) =>
      f.handle(
        {
          type: 'VERIFIKA_AZURE_HISTORY_APPEND',
          entry: { ...entry, id: String(i) },
        },
        sender
      )
    )
  )
  assert.deepEqual(replies, [{ ok: true }, { ok: true }, { ok: true }])
  assert.equal(f.values[K.HISTORY].length, 100)
  assert.deepEqual(
    f.values[K.HISTORY].slice(0, 3).map((e) => e.id),
    ['2', '1', '0']
  )
  assert.equal(f.values.privateToken, 'PRIVATE_CANARY')
})
test('Azure storage: fallo de aislamiento no permite operaciones ni divulga errores', async () => {
  const f = fixture(true)
  const reply = await f.handle(
    { type: 'VERIFIKA_AZURE_HISTORY_APPEND', entry },
    sender
  )
  assert.equal(reply.ok, false)
  assert.equal(f.calls.includes('get'), false)
  assert.equal(f.calls.includes('set'), false)
  assert.equal(JSON.stringify(reply).includes('PRIVATE_CANARY'), false)
  await assert.rejects(restrictAzureStorage(f.storage))
})
test('Azure storage: popup restringe ambas areas antes del token, que sigue solo en session', async () => {
  const f = fixture()
  const previous = globalThis.chrome
  globalThis.chrome = { storage: f.storage }
  try {
    await saveDemoToken('A'.repeat(43))
    assert.deepEqual(f.calls.slice(0, 2), [
      'local:restrict',
      'session:restrict',
    ])
    assert.equal(f.calls.at(-1), 'token:set')
    assert.equal(f.calls.includes('set'), false)
  } finally {
    globalThis.chrome = previous
  }
})
async function storageModule(azure, protocol, chrome) {
  const result = await build({
    configFile: false,
    publicDir: false,
    envDir: false,
    envPrefix: [],
    logLevel: 'silent',
    define: {
      'import.meta.env.VITE_AZURE_DEMO': JSON.stringify(String(azure)),
    },
    build: {
      write: false,
      minify: false,
      lib: { entry: 'src/lib/storage.js', formats: ['cjs'] },
    },
  })
  const module = { exports: {} }
  vm.runInNewContext(
    (Array.isArray(result) ? result : [result])
      .flatMap((item) => item.output)
      .find((x) => x.type === 'chunk').code,
    {
      module,
      exports: module.exports,
      chrome,
      location: { protocol },
    }
  )
  return module.exports
}
test('Azure content: solo mensajes de preferencias y append; ninguna lectura directa', async () => {
  const messages = []
  const listeners = new Set()
  const chrome = {
    storage: {
      local: {
        get() {
          assert.fail('direct read')
        },
        set() {
          assert.fail('direct write')
        },
      },
    },
    runtime: {
      id: 'id',
      async sendMessage(message) {
        messages.push(message)
        return { ok: true, preferences: { [K.AUTO_DETECT]: false } }
      },
      onMessage: {
        addListener(fn) {
          listeners.add(fn)
        },
        removeListener(fn) {
          listeners.delete(fn)
        },
      },
    },
  }
  const m = await storageModule(true, 'https:', chrome)
  assert.equal(await m.storageGet(K.AUTO_DETECT, true), false)
  await m.appendHistory(entry)
  await assert.rejects(m.storageGet(K.HISTORY))
  await assert.rejects(m.storageGet('privateToken'))
  await assert.rejects(m.storageSet(K.HISTORY, []))
  let changed
  const off = m.onStorageChange(K.AUTO_DETECT, (value) => {
    changed = value
  })
  const listener = [...listeners][0]
  const event = {
    type: 'VERIFIKA_AZURE_PREFERENCES_CHANGED',
    preferences: { [K.AUTO_DETECT]: true },
  }
  listener(event, { id: 'other' })
  assert.equal(changed, undefined)
  listener(event, { id: 'id' })
  assert.equal(changed, true)
  off()
  assert.equal(listeners.size, 0)
  assert.deepEqual(
    messages.map((x) => x.type),
    ['VERIFIKA_AZURE_PREFERENCES', 'VERIFIKA_AZURE_HISTORY_APPEND']
  )
})
test('Variante local: conserva get/set, historial y suscripcion directos', async () => {
  const f = fixture()
  const listeners = new Set()
  const chrome = {
    storage: {
      ...f.storage,
      onChanged: {
        addListener(fn) {
          listeners.add(fn)
        },
        removeListener(fn) {
          listeners.delete(fn)
        },
      },
    },
  }
  const m = await storageModule(false, 'https:', chrome)
  await m.storageSet(K.AUTO_DETECT, true)
  assert.equal(await m.storageGet(K.AUTO_DETECT), true)
  await m.appendHistory(entry)
  assert.equal(f.values[K.HISTORY][0].id, 'one')
  const off = m.onStorageChange(K.AUTO_DETECT, () => {})
  off()
  assert.equal(listeners.size, 0)
  assert.equal(
    f.calls.some((call) => call.includes('restrict')),
    false
  )
})

test('Azure worker real: bloquea verificacion si falla aislamiento y no retransmite secretos', async () => {
  const f = fixture(true)
  const listeners = []
  const changes = []
  const sent = []
  const chrome = {
    storage: {
      ...f.storage,
      onChanged: {
        addListener(fn) {
          changes.push(fn)
        },
      },
    },
    runtime: {
      id: 'id',
      onMessage: {
        addListener(fn) {
          listeners.push(fn)
        },
      },
    },
    tabs: {
      async query() {
        return [{ id: 1 }]
      },
      async sendMessage(...args) {
        sent.push(args)
      },
    },
  }
  const result = await build({
    configFile: false,
    publicDir: false,
    envDir: false,
    envPrefix: [],
    logLevel: 'silent',
    build: {
      write: false,
      minify: false,
      lib: {
        entry: 'src/background/azure-service-worker.js',
        formats: ['cjs'],
      },
    },
  })
  const code = (Array.isArray(result) ? result : [result])
    .flatMap((item) => item.output)
    .find((item) => item.type === 'chunk').code
  vm.runInNewContext(code, {
    chrome,
    crypto,
    URL,
    fetch() {
      assert.fail('No red')
    },
  })
  const reply = await new Promise((resolve) => {
    assert.equal(
      listeners[0](
        { type: 'VERIFIKA_AZURE_VERIFY', text: 'Una afirmacion publica' },
        sender,
        resolve
      ),
      true
    )
  })
  assert.equal(reply.ok, false)
  assert.equal(JSON.stringify(reply).includes('PRIVATE_CANARY'), false)
  assert.equal(f.calls.includes('get'), false)
  changes[0]({ privateToken: { newValue: 'PRIVATE_CANARY' } }, 'local')
  changes[0]({ privateToken: { newValue: 'PRIVATE_CANARY' } }, 'session')
  assert.equal(sent.length, 0)
})

test('Azure popup: acceso directo a historial sigue operativo tras restringir ambas areas', async () => {
  const f = fixture()
  const m = await storageModule(true, 'chrome-extension:', {
    storage: f.storage,
  })
  await m.storageSet(K.HISTORY, [entry])
  assert.equal((await m.storageGet(K.HISTORY))[0].id, 'one')
  await m.storageSet(K.HISTORY, [])
  assert.equal((await m.storageGet(K.HISTORY)).length, 0)
  assert.deepEqual(f.calls.slice(0, 2), ['local:restrict', 'session:restrict'])
})

test('Azure preferencias: valores inesperados nunca se retransmiten como datos privados', () => {
  const result = safePreferences({
    [K.AUTO_DETECT]: 'PRIVATE_CANARY',
    [K.SENSITIVITY]: { token: 'PRIVATE_CANARY' },
    privateToken: 'PRIVATE_CANARY',
  })
  assert.equal(JSON.stringify(result).includes('PRIVATE_CANARY'), false)
  assert.deepEqual(result, { [K.AUTO_DETECT]: true, [K.SENSITIVITY]: 'medium' })
})
test('Azure popup: fallo de restriccion local impide guardar el token en session', async () => {
  const f = fixture(true)
  const previous = globalThis.chrome
  globalThis.chrome = { storage: f.storage }
  try {
    await assert.rejects(saveDemoToken('A'.repeat(43)))
    assert.equal(f.calls.includes('token:set'), false)
  } finally {
    globalThis.chrome = previous
  }
})
