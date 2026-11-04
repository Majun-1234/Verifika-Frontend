import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import { build } from 'vite'
import react from '@vitejs/plugin-react'
import * as session from '../src/lib/demoSession.js'
import { createCredentialStore } from '../src/background/demoCredentials.js'

const bundle = await build({
  configFile: false,
  publicDir: false,
  envDir: false,
  envPrefix: [],
  logLevel: 'silent',
  plugins: [react()],
  build: {
    write: false,
    minify: false,
    lib: { entry: 'src/popup/DemoCredential.jsx', formats: ['cjs'] },
    rollupOptions: { external: (_id, importer) => !!importer },
  },
})
const code = (Array.isArray(bundle) ? bundle : [bundle])
  .flatMap((result) => result.output)
  .find((entry) => entry.type === 'chunk').code
function mount(value, failure, remember = false) {
  const statuses = [],
    values = {},
    calls = []
  const storage = {
    async setAccessLevel() {
      calls.push('access')
      if (failure === 'access') throw new Error('PRIVATE_ERROR')
    },
    async get(key) {
      return { [key]: values[key] }
    },
    async set(data) {
      calls.push('set')
      if (failure === 'set') throw new Error('PRIVATE_ERROR')
      Object.assign(values, data)
    },
    async remove(key) {
      calls.push('remove')
      if (failure === 'remove') throw new Error('PRIVATE_ERROR')
      delete values[key]
    },
  }
  const localValues = {}
  const store = createCredentialStore('id', {
    session: storage,
    local: {
      ...storage,
      async get() {
        return { ...localValues }
      },
      async remove(key) {
        delete localValues[key]
      },
      async set(value) {
        Object.assign(localValues, value)
      },
    },
  })
  const input = { current: { value } }
  let stateIndex = 0
  const jsx = (type, props) => ({ type, props })
  const module = { exports: {} }
  vm.runInNewContext(code, {
    module,
    exports: module.exports,
    require(id) {
      if (id === 'react')
        return {
          useRef: () => input,
          useEffect() {},
          useState(initial) {
            const status = stateIndex++ === 0
            return [
              stateIndex === 3 ? remember : initial,
              (v) => {
                if (status) statuses.push(v)
              },
            ]
          },
        }
      if (id === 'react/jsx-runtime') return { jsx, jsxs: jsx }
      if (id === '../lib/demoCredentialClient.js')
        return {
          async credentialRequest(action, options = {}) {
            const response = await store.handle(
              { type: 'VERIFIKA_AZURE_CREDENTIAL', action, ...options },
              { id: 'id', url: 'chrome-extension://id/popup.html' }
            )
            if (!response.ok) {
              const error = new Error('Storage')
              error.code = response.code
              throw error
            }
            return response.mode
          },
        }
      throw new Error('UNEXPECTED_IMPORT')
    },
  })
  const tree = module.exports()
  const children = tree.props.children
  return {
    statuses,
    values,
    calls,
    input,
    save: () => children.find((x) => x.type === 'button').props.onClick(),
    remove: () =>
      children.filter((x) => x.type === 'button')[1].props.onClick(),
    field: children.find((x) => x.type === 'input'),
  }
}

for (const value of [
  'ficticia',
  'A'.repeat(42),
  'A'.repeat(44),
  'Bearer ' + 'A'.repeat(43),
  'A'.repeat(42) + ' ',
]) {
  test(
    'Popup: formato inválido informa validación antes de Storage, longitud ' +
      value.length,
    async () => {
      const app = mount(value)
      await app.save()
      assert.match(app.statuses.at(-1), /exactamente 43/)
      assert.deepEqual(app.calls, [])
      assert.equal(app.input.current.value, '')
      assert.equal(app.field.props.maxLength, undefined)
    }
  )
}
test('Popup: credencial ficticia válida guarda y elimina, mediante worker autorizado', async () => {
  const app = mount('A'.repeat(43))
  await app.save()
  assert.equal(app.values[session.DEMO_TOKEN_KEY], 'A'.repeat(43))
  assert.match(app.statuses.at(-1), /guardada/)
  await app.remove()
  assert.equal(app.values[session.DEMO_TOKEN_KEY], undefined)
  assert.match(app.statuses.at(-1), /eliminada/)
})
for (const failure of ['access', 'set', 'remove']) {
  test(
    'Popup: fallo real de Storage diferenciado y saneado: ' + failure,
    async () => {
      const app = mount('A'.repeat(43), failure)
      if (failure === 'remove') await app.remove()
      else await app.save()
      assert.match(app.statuses.at(-1), /almacenamiento/)
      assert.equal(app.statuses.join().includes('PRIVATE_ERROR'), false)
    }
  )
}

test('Popup: opción recordar envía modalidad persistente y muestra solo estado', async () => {
  const app = mount('A'.repeat(43), undefined, true)
  await app.save()
  assert.match(app.statuses.at(-1), /este computador/)
  assert.equal(app.values[session.DEMO_TOKEN_KEY], undefined)
  assert.equal(app.input.current.value, '')
  assert.equal(app.statuses.join().includes('A'.repeat(43)), false)
  await app.remove()
  assert.match(app.statuses.at(-1), /eliminada/)
})
