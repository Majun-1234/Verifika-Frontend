import test from 'node:test'
import assert from 'node:assert/strict'
import { createFacebookLocalReview } from '../src/content/facebookLocalReview.js'

const text = 'Urgente: afirmación sintética para probar revisión local.'
const scope = (...nodes) => ({ querySelectorAll: () => nodes })

test('dos atributos, nodo recreado y espacios: una invitación, sin cliente automático', async () => {
  const model = createFacebookLocalReview('www.facebook.com', () => 0)
  const node = { innerText: text }
  let calls = 0
  const client = async (value) => {
    calls++
    assert.equal(value, text)
  }
  await model.scan(scope(node, node))
  await model.scan(scope({ innerText: text.replaceAll(' ', '  ') }))
  assert.equal(model.count(), 1)
  assert.equal(await model.confirm(client), false) // No se revisó aún.
  assert.equal(calls, 0)
  assert.deepEqual(model.review(), {
    hash: model.review().hash,
    text,
    state: 'presented',
  })
  assert.equal(calls, 0)
  assert.equal(await model.confirm(client, () => false), false)
  assert.equal(calls, 0)
  assert.equal(await model.confirm(client), true)
  assert.equal(calls, 1)
  assert.equal(model.count(), 0)
  assert.equal(await model.confirm(client), false)
  await model.scan(scope({ innerText: text }))
  assert.equal(model.count(), 0)
})

test('filtro medio, dominio, descarte y textos sin persistencia', async () => {
  for (const host of [
    'instagram.com',
    'x.com',
    'tiktok.com',
    'facebook.com.example.org',
  ]) {
    assert.equal(createFacebookLocalReview(host), null)
  }
  const model = createFacebookLocalReview('facebook.com')
  await model.scan(scope({ innerText: 'Un paseo cotidiano por el parque.' }))
  assert.equal(model.count(), 0)
  await model.scan(scope({ innerText: text }))
  assert.equal(model.review().text, text)
  model.dismiss()
  assert.equal(model.count(), 0)
  model.close()
  assert.equal(await model.scan(scope({ innerText: text })), null)
})

test('un intento explícito en curso, sin reintentos ante errores', async () => {
  const model = createFacebookLocalReview('facebook.com')
  await model.scan(scope({ innerText: text }))
  model.review()
  let release
  let calls = 0
  const client = () => {
    calls++
    return new Promise((resolve) => {
      release = resolve
    })
  }
  const pending = model.confirm(client)
  assert.equal(await model.confirm(client), false)
  model.dismiss()
  assert.equal(model.count(), 1)
  release()
  await pending
  assert.equal(calls, 1)
  await model.scan(scope({ innerText: text + ' Otro.' }))
  model.review()
  await assert.rejects(
    model.confirm(async () => {
      calls++
      throw new Error('simulado')
    }),
    /simulado/
  )
  assert.equal(model.count(), 0)
  assert.equal(await model.confirm(client), false)
  assert.equal(calls, 2)
})

test('captura revisada no cambia al mutar DOM; cola acotada', async () => {
  const model = createFacebookLocalReview('facebook.com')
  const node = { innerText: text }
  await model.scan(scope(node))
  model.review()
  node.innerText = 'Texto cambiado mientras se revisa.'
  await model.scan(scope(node))
  await model.confirm(async (value) => assert.equal(value, text))
  await model.scan(
    scope(
      ...Array.from({ length: 30 }, (_, i) => ({ innerText: `${text} ${i}` }))
    )
  )
  assert.equal(model.count(), 20)
})

test('expiración permite detectar nuevamente; detección no significa intento', async () => {
  let time = 0
  const model = createFacebookLocalReview('facebook.com', () => time)
  await model.scan(scope({ innerText: text }))
  model.dismiss()
  time = 599999
  await model.scan(scope({ innerText: text }))
  assert.equal(model.count(), 0)
  time = 600000
  await model.scan(scope({ innerText: text }))
  assert.equal(model.count(), 1)
})
