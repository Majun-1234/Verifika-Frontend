import test from 'node:test'
import assert from 'node:assert/strict'
import {
  createCredentialStore,
  REMEMBERED_TOKEN_KEY as R,
  CREDENTIAL_MESSAGE as T,
} from '../src/background/demoCredentials.js'
import { DEMO_TOKEN_KEY as S } from '../src/lib/demoSession.js'
import { createDemoHandler } from '../src/background/azureDemo.js'
const token = 'A'.repeat(43)
const popup = { id: 'id', url: 'chrome-extension://id/popup.html' }
function fixture() {
  const area = () => ({
    values: {},
    fail: '',
    async setAccessLevel(v) {
      assert.equal(v.accessLevel, 'TRUSTED_CONTEXTS')
      if (this.fail === 'access') throw Error(token)
    },
    async get(k) {
      if (this.fail === 'get') throw Error(token)
      return { [k]: this.values[k] }
    },
    async set(v) {
      if (this.fail === 'set') throw Error(token)
      Object.assign(this.values, v)
    },
    async remove(k) {
      if (this.fail === 'remove') throw Error(token)
      delete this.values[k]
    },
  })
  const storage = { session: area(), local: area() }
  const store = createCredentialStore('id', storage)
  return {
    storage,
    store,
    send: (action, options = {}) =>
      store.handle({ type: T, action, ...options }, popup),
  }
}
test('Persistencia: sesión heredada, ambas modalidades, olvido y reinicio worker', async () => {
  const { storage, store, send } = fixture()
  storage.session.values[S] = token
  assert.equal(await store.token(), token)
  for (const remember of [true, false, true]) {
    assert.deepEqual(await send('save', { token, remember }), {
      ok: true,
      mode: remember ? 'local' : 'session',
    })
    assert.equal(
      storage[remember ? 'session' : 'local'].values[remember ? S : R],
      undefined
    )
    assert.equal(await createCredentialStore('id', storage).token(), token)
  }
  assert.equal(JSON.stringify(await send('status')).includes(token), false)
  assert.deepEqual(await send('forget'), { ok: true, mode: 'none' })
  assert.equal(await store.token(), undefined)
})
test('Persistencia: remitentes y campos ajenos rechazados sin exponer credencial', async () => {
  const { store, send } = fixture()
  await send('save', { token, remember: true })
  for (const sender of [
    { ...popup, id: 'other' },
    { ...popup, tab: { id: 1 } },
    { ...popup, url: 'https://facebook.com' },
    { ...popup, url: popup.url + '?spoof' },
  ])
    assert.equal(
      (await store.handle({ type: T, action: 'status' }, sender)).ok,
      false
    )
  assert.equal((await send('status', { key: R })).ok, false)
  assert.equal((await send('save', { token, remember: 'true' })).ok, false)
})
for (const failure of ['access', 'get', 'set', 'remove'])
  test('Persistencia: error parcial saneado ' + failure, async () => {
    const { storage, send } = fixture()
    await send('save', { token, remember: false })
    storage.local.fail = failure
    const result = await send('save', { token, remember: true })
    assert.equal(result.ok, false)
    assert.equal(JSON.stringify(result).includes(token), false)
  })
test('Persistencia: olvido intenta ambas áreas aunque falle una', async () => {
  const { storage, send } = fixture()
  storage.local.values[R] = token
  storage.session.values[S] = token
  storage.session.fail = 'remove'
  assert.equal((await send('forget')).ok, false)
  assert.equal(storage.local.values[R], undefined)
})
test('Persistencia: dos copias ambiguas bloquean verificación y no invocan red', async () => {
  const { storage, store } = fixture()
  storage.local.values[R] = token
  storage.session.values[S] = token
  const handler = createDemoHandler(
    'id',
    storage.session,
    () => assert.fail('No red'),
    store.token
  )
  assert.equal(
    (
      await handler(
        { type: 'VERIFIKA_AZURE_VERIFY', text: 'Afirmación sintética pública' },
        {
          id: 'id',
          url: 'https://facebook.com/post',
          tab: { id: 1 },
          frameId: 0,
        }
      )
    ).ok,
    false
  )
})
test('Persistencia: Bearer recordado solo se envía al endpoint fijo', async () => {
  const { storage, store, send } = fixture()
  await send('save', { token, remember: true })
  let calls = 0
  const handler = createDemoHandler(
    'id',
    storage.session,
    async (url, options) => {
      calls++
      assert.match(url, /^https:\/\/verifika-api-[^/]+\/api\/verify$/)
      assert.equal(options.headers.Authorization, 'Bearer ' + token)
      return new Response(JSON.stringify({ verdict: 'neutral' }))
    },
    store.token
  )
  const result = await handler(
    { type: 'VERIFIKA_AZURE_VERIFY', text: 'Afirmación sintética pública' },
    { id: 'id', url: 'https://facebook.com/post', tab: { id: 1 }, frameId: 0 }
  )
  assert.equal(result.ok, true)
  assert.equal(calls, 1)
  assert.equal(JSON.stringify(result).includes(token), false)
})
test('Persistencia: escrituras simultáneas quedan serializadas sin duplicados', async () => {
  const { storage, send } = fixture()
  await Promise.all([
    send('save', { token, remember: true }),
    send('save', { token, remember: false }),
  ])
  assert.equal(storage.local.values[R], undefined)
  assert.equal(storage.session.values[S], token)
})

test('Persistencia: incertidumbre bloquea token hasta olvido confirmado', async () => {
  const { storage, store, send } = fixture()
  await send('save', { token, remember: true })
  storage.local.fail = 'remove'
  assert.equal((await send('forget')).ok, false)
  storage.local.fail = ''
  await assert.rejects(store.token())
  assert.equal((await send('status')).ok, false)
  assert.equal((await send('forget')).ok, true)
  assert.equal(await store.token(), undefined)
})
