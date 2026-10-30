import test from 'node:test'
import assert from 'node:assert/strict'
import {
  createDemoHandler,
  DEMO_ENDPOINT,
} from '../src/background/azureDemo.js'
import {
  saveDemoToken,
  removeDemoToken,
  hasDemoToken,
  DEMO_TOKEN_KEY,
} from '../src/lib/demoSession.js'

const token = 'A'.repeat(43) // Sintético; nunca se envía a la red.
const sender = {
  id: 'extension-id',
  tab: { id: 1 },
  frameId: 0,
  url: 'https://www.facebook.com/post',
}
const message = {
  type: 'VERIFIKA_AZURE_VERIFY',
  text: 'Una afirmación pública sintética.',
}
function session() {
  const values = {}
  return {
    async setAccessLevel(value) {
      assert.deepEqual(value, { accessLevel: 'TRUSTED_CONTEXTS' })
    },
    async get(key) {
      return { [key]: values[key] }
    },
    async set(data) {
      Object.assign(values, data)
    },
    async remove(key) {
      delete values[key]
    },
  }
}
test('Azure: guardar, consultar presencia y eliminar solo en sesión', async () => {
  const storage = session()
  assert.equal(await hasDemoToken(storage), false)
  await saveDemoToken(token, storage)
  assert.equal(await hasDemoToken(storage), true)
  assert.equal((await storage.get(DEMO_TOKEN_KEY))[DEMO_TOKEN_KEY], token)
  await removeDemoToken(storage)
  assert.equal(await hasDemoToken(storage), false)
  await assert.rejects(saveDemoToken('invalid', storage))
})
test('Azure: sin credencial no hay solicitud; eliminarla impide llamadas posteriores', async () => {
  const storage = session()
  const handle = createDemoHandler('extension-id', storage, () =>
    assert.fail('No debe llamar')
  )
  assert.equal((await handle(message, sender)).ok, false)
  await saveDemoToken(token, storage)
  await removeDemoToken(storage)
  assert.equal((await handle(message, sender)).ok, false)
})
test('Azure: POST manual fijo con Bearer y contrato compatible', async () => {
  const storage = session()
  await saveDemoToken(token, storage)
  const result = {
    verdict: 'neutral',
    confidence: 0,
    explanation: 'Simulada',
    evidence: 'Simulada',
    sources: [],
  }
  let calls = 0
  const handle = createDemoHandler(
    'extension-id',
    storage,
    async (url, options) => {
      calls++
      assert.equal(url, DEMO_ENDPOINT)
      assert.equal(new URL(url).protocol, 'https:')
      assert.equal(options.headers.Authorization, 'Bearer ' + token)
      assert.equal(options.redirect, 'error')
      assert.equal(options.credentials, 'omit')
      assert.equal(options.method, 'POST')
      assert.deepEqual(JSON.parse(options.body), { text: message.text })
      return new Response(JSON.stringify(result))
    }
  )
  const reply = await handle(message, sender)
  assert.equal(reply.ok, true)
  for (const key of Object.keys(result))
    assert.deepEqual(reply.result[key], result[key])
  assert.equal(typeof reply.result.analyzedAt, 'string')
  assert.equal(JSON.stringify(reply).includes(token), false)
  assert.equal(calls, 1)
})
for (const badSender of [
  {},
  { ...sender, id: 'external' },
  { ...sender, tab: undefined },
  { ...sender, frameId: 1 },
  { ...sender, url: 'https://facebook.com.evil.example/' },
  { ...sender, url: 'http://facebook.com/' },
  { ...sender, url: 'https://example.org' },
]) {
  test(
    'Azure: rechaza remitente no autorizado ' + JSON.stringify(badSender),
    async () => {
      const handle = createDemoHandler('extension-id', session(), () =>
        assert.fail('No red')
      )
      assert.equal((await handle(message, badSender)).ok, false)
    }
  )
}
for (const badMessage of [
  { ...message, url: 'https://example.org' },
  { ...message, token },
  { ...message, type: 'VERIFIKA_LOCAL_VERIFY' },
  { ...message, text: 'x' },
  { ...message, text: 'x'.repeat(50001) },
]) {
  test(
    'Azure: rechaza mensaje inválido ' +
      Object.keys(badMessage).join('/') +
      String(badMessage.text?.length),
    async () => {
      const handle = createDemoHandler('extension-id', session(), () =>
        assert.fail('No red')
      )
      assert.equal((await handle(badMessage, sender)).ok, false)
    }
  )
}
for (const status of [401, 429, 503, 500]) {
  test('Azure: error HTTP saneado ' + status, async () => {
    const storage = session()
    await saveDemoToken(token, storage)
    const handle = createDemoHandler(
      'extension-id',
      storage,
      async () => new Response('SECRET_CANARY', { status })
    )
    const reply = await handle(message, sender)
    assert.equal(reply.ok, false)
    assert.equal(JSON.stringify(reply).includes('SECRET_CANARY'), false)
    assert.equal(JSON.stringify(reply).includes(token), false)
  })
}
test('Azure: doble clic y pestañas simultáneas no duplican fetch', async () => {
  const storage = session()
  await saveDemoToken(token, storage)
  let release
  let calls = 0
  const blocked = new Promise((resolve) => {
    release = resolve
  })
  const handle = createDemoHandler('extension-id', storage, async () => {
    calls++
    await blocked
    return new Response('{}')
  })
  const first = handle(message, sender)
  const other = await handle(message, { ...sender, tab: { id: 2 } })
  assert.equal(other.ok, false)
  release()
  assert.equal((await first).ok, true)
  assert.equal(calls, 1)
})
test('Azure: red o redirección fallida no filtra errores ni reintenta', async () => {
  const storage = session()
  await saveDemoToken(token, storage)
  let calls = 0
  const handle = createDemoHandler('extension-id', storage, async () => {
    calls++
    throw new Error(token)
  })
  const reply = await handle(message, sender)
  assert.equal(reply.ok, false)
  assert.equal(JSON.stringify(reply).includes(token), false)
  assert.equal(calls, 1)
})
