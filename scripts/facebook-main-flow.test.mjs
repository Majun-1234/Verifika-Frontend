import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import { build } from 'vite'
import react from '@vitejs/plugin-react'

// Compila el ContentApp real en memoria; imports, reloj, DOM y cliente son dobles.
// No se inicia navegador, servidor ni se escribe un bundle de prueba.
const bundles = new Map()
for (const local of [false, true, 'azure', 'azure-diagnostics']) {
  const result = await build({
    configFile: false,
    publicDir: false,
    logLevel: 'silent',
    plugins: [react()],
    define: {
      'import.meta.env.VITE_SCAN_DIAGNOSTICS': JSON.stringify(
        String(local === 'azure-diagnostics')
      ),
      'import.meta.env.VITE_LOCAL_EXTENSION': JSON.stringify(
        String(local === true)
      ),
      'import.meta.env.VITE_AZURE_DEMO': JSON.stringify(
        String(local === 'azure' || local === 'azure-diagnostics')
      ),
    },
    build: {
      write: false,
      minify: false,
      lib: {
        entry: 'src/content/ContentApp.jsx',
        formats: ['cjs'],
        fileName: () => 'test.cjs',
      },
      rollupOptions: { external: (_id, importer) => !!importer },
    },
  })
  const outputs = Array.isArray(result) ? result : [result]
  bundles.set(
    local,
    outputs
      .flatMap((output) => output.output)
      .find((file) => file.type === 'chunk').code
  )
}

function mount(hostname, autoDetect, local = false, historyFailure) {
  const effects = [],
    intervals = [],
    calls = [],
    callbacks = [],
    updates = []
  let states = 0
  const jsx = (type, props) => ({ type, props })
  const hooks = {
    useState(initial) {
      return [
        states++ === 0 ? autoDetect : initial,
        (value) => updates.push(value),
      ]
    },
    useRef: (value) => ({ current: value }),
    useCallback: (fn) => {
      callbacks.push(fn)
      return fn
    },
    useEffect: (fn) => effects.push(fn),
  }
  const client = async (text) => {
    calls.push(text)
    return { verdict: 'neutral' }
  }
  const modules = {
    './azureAutoScan.js': { startAzureScan: () => () => {} },
    react: hooks,
    'react/jsx-runtime': { jsx, jsxs: jsx },
    '../lib/apiClient': { verifyClaim: client },
    '../lib/keywordFilter': { looksSuspicious: () => true },
    './feedScanner': {
      findNewPosts: () => [{ text: 'Texto sintético genérico' }],
      findFocusedPost: () => ({ text: 'Texto enfocado' }),
    },
    '../lib/storage': {
      storageGet: async (_key, fallback) => fallback,
      appendHistory: async () => {
        if (historyFailure) throw historyFailure
      },
      onStorageChange: () => () => {},
    },
    '../lib/storageKeys': {
      STORAGE_KEYS: {},
      DEFAULT_SETTINGS: { autoDetect: true, sensitivity: 'medium' },
    },
  }
  const module = { exports: {} }
  const context = {
    module,
    exports: module.exports,
    require: (id) => modules[id] ?? { default: id, __esModule: true },
    location: { hostname },
    window: { getSelection: () => 'Texto seleccionado sintético' },
    setInterval: (fn) => {
      intervals.push(fn)
      return intervals.length
    },
    clearInterval() {},
    chrome: {
      runtime: {
        sendMessage: async (message) => ({
          ok: true,
          result: await client(message.text),
        }),
      },
    },
    console,
  }
  vm.runInNewContext(bundles.get(local), context)
  const Component = module.exports.default ?? module.exports
  const tree = Component()
  for (const effect of effects) effect()
  return { tree, calls, intervals, callbacks, updates }
}

function nodes(tree) {
  if (!tree || typeof tree !== 'object') return []
  const children = [tree.props?.children].flat(Infinity)
  return [tree, ...children.flatMap(nodes)]
}

for (const local of [false, true])
  for (const auto of [false, true]) {
    test(`Facebook: ningún intervalo automático de verificación (local=${local}, AUTO_DETECT=${auto})`, async () => {
      const app = mount('www.facebook.com', auto, local)
      assert.equal(app.intervals.length, 0)
      assert.equal(app.calls.length, 0)
      const review = nodes(app.tree).find(
        (node) => typeof node.props?.onVerify === 'function'
      )
      assert.ok(review, 'La revisión existe independientemente de AUTO_DETECT')
      // Simula exclusivamente la confirmación que el controlador ya exige tras revisar.
      await review.props.onVerify('Texto confirmado sintético')
      assert.deepEqual(app.calls, ['Texto confirmado sintético'])
    })
  }

for (const host of ['www.instagram.com', 'x.com', 'www.tiktok.com']) {
  test(`${host}: conserva el escaneo normal y respeta AUTO_DETECT`, async () => {
    const active = mount(host, true)
    assert.equal(active.intervals.length, 1)
    await active.intervals[0]()
    assert.equal(active.calls.length, 1)
    assert.equal(mount(host, false).intervals.length, 0)
    assert.equal(mount(host, true, true).intervals.length, 0)
  })
}

for (const local of [false, true]) {
  test(`Facebook: selección manual conservada (local=${local})`, async () => {
    const app = mount('facebook.com', false, local)
    app.tree.props.onPointerDownCapture()
    const button = nodes(app.tree).find(
      (node) =>
        node.type === 'button' && typeof node.props.onPointerDown === 'function'
    )
    assert.ok(button)
    await button.props.onClick()
    assert.deepEqual(app.calls, ['Texto seleccionado sintético'])
  })
}

for (const host of ['www.facebook.com', 'x.com', 'www.instagram.com']) {
  test(
    'Azure retira verificación manual; botón sin alertas no solicita análisis: ' +
      host,
    async () => {
      const app = mount(host, true, 'azure')
      assert.equal(app.intervals.length, 0)
      assert.equal(app.calls.length, 0)
      assert.equal(
        nodes(app.tree).some(
          (node) => typeof node.props?.onVerify === 'function'
        ),
        false
      )
      let stopped = false
      app.tree.props.onClickCapture({
        isTrusted: false,
        stopPropagation() {
          stopped = true
        },
      })
      assert.equal(stopped, true)
      assert.equal(app.tree.props.onPointerDownCapture, undefined)
      const button = nodes(app.tree).find(
        (node) =>
          node.type === 'button' &&
          typeof node.props.onPointerDown === 'function'
      )
      assert.equal(button, undefined)
      const floating = nodes(app.tree).find(
        (node) => node.props?.automatic === true
      )
      assert.ok(floating)
      floating.props.onActivate(false)
      assert.equal(app.calls.length, 0)
    }
  )
}

for (const variant of [false, true, 'azure', 'azure-diagnostics']) {
  test(
    'Historial: error conserva comportamiento de variante ' + variant,
    async () => {
      const failure = new Error('PRIVATE_HISTORY_FAILURE')
      const app = mount('www.instagram.com', false, variant, failure)
      // Primer useCallback del componente real: appendToHistory.
      const append = app.callbacks[0]
      assert.equal(typeof append, 'function')
      if (variant === 'azure' || variant === 'azure-diagnostics') {
        await assert.doesNotReject(append({ id: 'synthetic' }))
        assert.ok(
          app.updates.includes(
            'El resultado no se pudo guardar en el historial.'
          )
        )
        assert.equal(
          JSON.stringify(app.updates).includes('PRIVATE_HISTORY_FAILURE'),
          false
        )
      } else {
        await assert.rejects(
          append({ id: 'synthetic' }),
          (error) => error === failure
        )
        assert.equal(
          app.updates.includes(
            'El resultado no se pudo guardar en el historial.'
          ),
          false
        )
      }
      assert.equal(app.calls.length, 0)
    }
  )
}

for (const variant of ['azure', 'azure-diagnostics']) {
  test('bandera de diagnóstico aislada: ' + variant, () => {
    const app = mount('x.com', true, variant)
    const status = nodes(app.tree).find(
      (node) => typeof node.props?.onResume === 'function'
    )
    assert.ok(status)
    assert.equal(status.props.diagnostics, variant === 'azure-diagnostics')
    assert.equal(typeof status.props.onResume, 'function')
    assert.equal(app.calls.length, 0)
  })
}
