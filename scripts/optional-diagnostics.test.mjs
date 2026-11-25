import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import { build } from 'vite'
import react from '@vitejs/plugin-react'
import { createDemoHandler } from '../src/background/azureDemo.js'
import { requestScan } from '../src/content/azureAutoScan.js'

const result = await build({
  configFile: false,
  publicDir: false,
  envDir: false,
  envPrefix: [],
  logLevel: 'silent',
  plugins: [react()],
  build: {
    write: false,
    minify: false,
    lib: { entry: 'src/content/ScanStatus.jsx', formats: ['cjs'] },
    rollupOptions: { external: (_id, importer) => !!importer },
  },
})
const code = [result]
  .flat()
  .flatMap((r) => r.output)
  .find((r) => r.type === 'chunk').code
const module = { exports: {} }
const jsx = (type, props) => ({ type, props })
vm.runInNewContext(code, {
  module,
  exports: module.exports,
  require: () => ({ jsx, jsxs: jsx }),
})
const Status = module.exports.default ?? module.exports
const nodes = (item) =>
  item && typeof item === 'object'
    ? [item, ...[item.props?.children].flat(Infinity).flatMap(nodes)]
    : []
test('normal no muestra panel vacío ni contadores; desarrollo sí', () => {
  const message =
    'Credencial disponible; acceso aún no confirmado por el servidor. Escáner activo. Candidatos: 7.'
  assert.equal(Status({ message }), null)
  assert.equal(Status({}), null)
  assert.ok(
    nodes(Status({ diagnostics: true, message })).some(
      (n) => n.props?.children === message
    )
  )
})
test('errores, recuperación accesible y estado pendiente permanecen visibles', () => {
  let resumed = 0
  const tree = Status({
    message: 'Escaneo suspendido: HTTP 503.',
    onResume: () => resumed++,
  })
  const button = nodes(tree).find((n) => n.type === 'button')
  button.props.onClick()
  assert.equal(resumed, 1)
  assert.equal(button.props.disabled, false)
  assert.equal(
    nodes(Status({ message: 'Escaneo suspendido.', pending: true })).find(
      (n) => n.type === 'button'
    ).props.disabled,
    true
  )
  assert.ok(
    nodes(Status({ error: 'No se pudo guardar el historial.' })).some(
      (n) => n.props?.role === 'alert'
    )
  )
})
test('HTTP vence a 70 s, aborta y conserva exclusión hasta terminar', async (t) => {
  let expire,
    delay,
    release,
    cleared = false
  t.mock.method(globalThis, 'setTimeout', (fn, ms) => {
    expire = fn
    delay = ms
    return 9
  })
  t.mock.method(globalThis, 'clearTimeout', () => {
    cleared = true
  })
  const handler = createDemoHandler(
    'extension-id',
    {},
    async (_url, options) => {
      options.signal.addEventListener('abort', () => {})
      await new Promise((resolve) => {
        release = resolve
      })
      if (options.signal.aborted) throw new Error('aborted')
    },
    async () => 'A'.repeat(43)
  )
  const sender = {
    id: 'extension-id',
    tab: { id: 1 },
    frameId: 0,
    url: 'https://x.com/post',
  }
  const pending = handler(
    { type: 'VERIFIKA_AZURE_VERIFY', text: 'Afirmación sintética suficiente.' },
    sender
  )
  await Promise.resolve()
  assert.equal(delay, 70000)
  assert.equal(handler.isPending(), true)
  expire()
  assert.equal(handler.isPending(), true)
  release()
  const response = await pending
  assert.equal(response.code, 'TIMEOUT')
  assert.equal(handler.isPending(), false)
  assert.equal(cleared, true)
})
test('puente concede 75 s a verificación y conserva 5 s para estado', async (t) => {
  const delays = []
  t.mock.method(globalThis, 'setTimeout', (_fn, ms) => {
    delays.push(ms)
    return 1
  })
  t.mock.method(globalThis, 'clearTimeout', () => {})
  const runtime = { sendMessage: async () => ({ ok: true }) }
  await requestScan({ action: 'verify' }, runtime)
  await requestScan({ action: 'status' }, runtime)
  assert.deepEqual(delays, [75000, 5000])
})
