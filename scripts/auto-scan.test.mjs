import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import { build } from 'vite'
import react from '@vitejs/plugin-react'
import {
  createVisibleScan,
  candidateSelector,
  startAzureScan,
  requestScan,
} from '../src/content/azureAutoScan.js'
import { createAutoScanWorker } from '../src/background/autoScanWorker.js'
import { createDemoHandler } from '../src/background/azureDemo.js'
import { AUTO_MESSAGE, AUTO_STATE_KEY } from '../src/lib/autoScanPolicy.js'
import { STORAGE_KEYS } from '../src/lib/storageKeys.js'

const settle = () => new Promise((resolve) => setImmediate(resolve))
const deferred = () => {
  let resolve
  const promise = new Promise((done) => {
    resolve = done
  })
  return { promise, resolve }
}
const post = (suffix) => ({
  innerText: 'Urgente: afirmación sintética ' + suffix,
  visible: true,
})
function controllerFixture() {
  let time = 0,
    hidden = false
  const nodes = [],
    sent = [],
    results = [],
    messages = []
  const status = {
    ok: true,
    available: true,
    enabled: true,
    suspended: '',
    busy: false,
    revision: '1',
    sensitivity: 'medium',
  }
  let response = async () => ({ ok: true, result: { verdict: 'neutral' } })
  let onStatus = () => ({ ...status })
  const request = async (message) => {
    if (message.action === 'status') return onStatus()
    sent.push(message)
    if (message.action === 'verify') return response(message)
    return { ok: true }
  }
  const engine = createVisibleScan({
    candidates: () => nodes,
    visible: (node) => node.visible,
    hidden: () => hidden,
    now: () => time,
    request,
    onResult: (...args) => results.push(args),
    onState: (...args) => messages.push(args),
    onClear: () => {},
  })
  return {
    engine,
    nodes,
    sent,
    status,
    results,
    messages,
    time(value) {
      time = value
    },
    hidden(value) {
      hidden = value
      engine.visibilityChanged()
    },
    response(fn) {
      response = fn
    },
    onStatus(fn) {
      onStatus = fn
    },
    async tick(value) {
      if (value !== undefined) time = value
      await engine.tick()
      await settle()
    },
    verifies: () => sent.filter((message) => message.action === 'verify'),
  }
}

test('diagnóstico distingue descarte textual de permanencia sin registrar contenido', async () => {
  const f = controllerFixture()
  f.nodes.push({
    innerText: 'Qué lindo día para salir a caminar con amigos.',
    visible: true,
  })
  await f.tick(0)
  await f.tick(31000)
  assert.equal(f.verifies().length, 0)
  assert.match(f.messages.at(-1)[0], /Sin señales del filtro: 1/)
  assert.ok(!f.messages.at(-1)[0].includes('Qué lindo'))
  f.nodes[0].innerText = post('señal simulada').innerText
  await f.tick(32000)
  assert.match(f.messages.at(-1)[0], /Esperando permanencia: 1/)
  await f.tick(34000)
  assert.equal(f.verifies().length, 1)
})

test('afirmación económica visible se admite tras dos segundos y no se repite', async () => {
  const f = controllerFixture()
  const text =
    'El convenio colectivo incluye bonos de $13,5 millones e ingresos mínimos de $1,3 millones.'
  f.nodes.push({ innerText: text, visible: true })
  await f.tick(0)
  await f.tick(1999)
  assert.equal(f.verifies().length, 0)
  await f.tick(2000)
  assert.equal(f.verifies().length, 1)
  assert.equal(f.verifies()[0].text, text)
  f.nodes.splice(0, 1, { innerText: text, visible: true })
  await f.tick(3000)
  await f.tick(5000)
  assert.equal(f.verifies().length, 1)
})

test('diagnóstico distingue ausencia de candidatos y falta de visibilidad', async () => {
  const f = controllerFixture()
  await f.tick(0)
  assert.match(f.messages.at(-1)[0], /Candidatos: 0/)
  f.nodes.push({ ...post('fuera'), visible: false })
  await f.tick(1000)
  assert.match(f.messages.at(-1)[0], /No visibles u ocluidos: 1/)
  assert.equal(f.verifies().length, 0)
})

test('visible dos segundos continuos; scroll rápido reinicia permanencia y no lee precargadas', async () => {
  const f = controllerFixture(),
    a = post('uno'),
    off = {
      visible: false,
      get innerText() {
        return assert.fail('No leer fuera de viewport')
      },
    }
  f.nodes.push(a, off)
  await f.tick(0)
  await f.tick(1999)
  assert.equal(f.verifies().length, 0)
  a.visible = false
  f.engine.leave(a)
  await f.tick(2000)
  a.visible = true
  await f.tick(2100)
  await f.tick(4099)
  assert.equal(f.verifies().length, 0)
  await f.tick(4100)
  assert.equal(f.verifies().length, 1)
})
test('nodos recreados y espacios no repiten; cambios de texto vuelven a esperar dos segundos', async () => {
  const f = controllerFixture(),
    a = post('uno')
  f.nodes.push(a)
  await f.tick(0)
  await f.tick(2000)
  f.nodes.splice(0, 1, { ...a, innerText: a.innerText.replaceAll(' ', '\n  ') })
  await f.tick(3000)
  await f.tick(5000)
  assert.equal(f.verifies().length, 1)
  f.nodes[0].innerText = post('distinto').innerText
  await f.tick(5100)
  await f.tick(7000)
  assert.equal(f.verifies().length, 1)
  await f.tick(7100)
  assert.equal(f.verifies().length, 2)
})
test('una activa, máximo dos pendientes, descarta pendientes al salir del viewport', async () => {
  const f = controllerFixture(),
    waiting = deferred()
  f.response(() => waiting.promise)
  f.nodes.push(...[1, 2, 3, 4].map(post))
  await f.tick(0)
  await f.tick(2000)
  await f.tick(2250)
  assert.equal(f.verifies().length, 1)
  assert.equal(f.engine.pendingCount(), 2)
  f.nodes[1].visible = false
  f.engine.leave(f.nodes[1])
  assert.equal(f.engine.pendingCount(), 1)
  waiting.resolve({ ok: true, result: {} })
  await settle()
  await f.tick(2500)
  assert.equal(f.verifies().length, 2)
  assert.notEqual(f.verifies()[1].text, f.nodes[1].innerText)
})
for (const kind of ['hidden', 'disabled', 'logout', 'close']) {
  test('vacía pendientes y descarta respuesta tardía: ' + kind, async () => {
    const f = controllerFixture(),
      waiting = deferred()
    f.response(() => waiting.promise)
    f.nodes.push(post(1), post(2), post(3))
    await f.tick(0)
    await f.tick(2000)
    await f.tick(2250)
    if (kind === 'hidden') f.hidden(true)
    if (kind === 'close') f.engine.close()
    if (kind === 'disabled') f.status.enabled = false
    if (kind === 'logout') f.status.available = false
    await f.tick(2500)
    assert.equal(f.engine.pendingCount(), 0)
    assert.ok(f.sent.some((message) => message.action === 'cancel'))
    waiting.resolve({ ok: true, result: {} })
    await settle()
    await f.tick(6000)
    assert.equal(f.results.length, 0)
    assert.equal(f.verifies().length, 1)
  })
}
test('revalida visibilidad y autenticación después del await inmediatamente anterior al envío', async () => {
  for (const kind of ['visibility', 'auth', 'preference']) {
    const f = controllerFixture(),
      a = post(1)
    f.nodes.push(a)
    await f.tick(0)
    let calls = 0
    f.onStatus(() => {
      calls++
      if (calls === 2) {
        if (kind === 'visibility') a.visible = false
        if (kind === 'auth') f.status.available = false
        if (kind === 'preference') f.status.enabled = false
      }
      return { ...f.status }
    })
    await f.tick(2000)
    assert.equal(f.verifies().length, 0)
  }
})
test('error suspende y no reintenta; diferenciar disponibilidad de aceptación', async () => {
  const f = controllerFixture()
  f.nodes.push(post(1), post(2))
  f.response(async () => ({
    ok: false,
    code: 'suspended',
    error: 'Servicio no disponible',
  }))
  await f.tick(0)
  assert.ok(
    f.messages.some(([message]) => message.includes('aún no confirmado'))
  )
  await f.tick(2000)
  await f.tick(5000)
  await f.tick(9000)
  assert.equal(f.verifies().length, 1)
  assert.equal(f.engine.pendingCount(), 0)
  assert.ok(
    f.messages.some(([message]) => message.includes('Servicio no disponible'))
  )
  assert.equal(f.results.length, 0)
})
test('dominios y selectores limitados a plataformas existentes', () => {
  for (const site of [
    'facebook.com',
    'instagram.com',
    'x.com',
    'twitter.com',
    'tiktok.com',
  ])
    assert.ok(candidateSelector('www.' + site))
  assert.equal(candidateSelector('facebook.com.evil.example'), null)
  assert.equal(candidateSelector('youtube.com'), null)
})

const sender = {
  id: 'extension',
  tab: { id: 1 },
  frameId: 0,
  url: 'https://www.facebook.com/feed',
}

test('puente sin respuesta termina y rechaza respuestas tardías sin reenvío', async () => {
  const late = deferred()
  let calls = 0
  await assert.rejects(
    requestScan(
      { action: 'status' },
      {
        sendMessage() {
          calls++
          return late.promise
        },
      },
      5
    ),
    /WORKER_UNAVAILABLE/
  )
  late.resolve({ ok: true })
  await settle()
  assert.equal(calls, 1)
})

test('fallo HTTP → recarga → reactivación explícita conserva suspensión y deduplicación', async () => {
  let fail = true,
    now = 0,
    pendingRequests = 0
  const f = workerFixture(async () =>
    fail
      ? new Response('private provider response', { status: 502 })
      : new Response(JSON.stringify({ verdict: 'neutral' }))
  )
  const nodes = [post('primer intento')],
    messages = [],
    actions = []
  const create = () =>
    createVisibleScan({
      candidates: () => nodes,
      visible: (n) => n.visible,
      hidden: () => false,
      now: () => now,
      request: (message) => {
        actions.push(message.action)
        pendingRequests++
        return f
          .worker()
          .handle(message, sender)
          .finally(() => {
            pendingRequests--
          })
      },
      onResult() {},
      onClear() {},
      onState: (message) => messages.push(message),
    })
  const drain = async () => {
    for (let i = 0; pendingRequests && i < 2000; i++)
      await new Promise((resolve) => setTimeout(resolve, 1))
    assert.equal(pendingRequests, 0, 'Las solicitudes simuladas deben terminar')
    await settle()
  }
  let scanner = create()
  await scanner.tick()
  now = 2000
  await scanner.tick()
  await drain()
  assert.equal(f.calls(), 1)
  assert.match(messages.at(-1), /HTTP 502/)
  assert.ok(!messages.at(-1).includes('private'))
  assert.equal(actions.includes('cancel'), false)
  scanner.close()
  f.restart()
  scanner = create()
  await scanner.tick()
  assert.match(messages.at(-1), /suspendido.*HTTP 502/)
  now = 10000
  await scanner.tick()
  assert.equal(f.calls(), 1)
  fail = false
  await scanner.resume()
  now = 12000
  await scanner.tick()
  await drain()
  assert.equal(f.calls(), 1) // Failed content is not retried, even after recovery.
  nodes.splice(0, 1, post('otra publicación'))
  now = 13000
  await scanner.tick()
  now = 15000
  await scanner.tick()
  await drain()
  assert.equal(f.calls(), 2)
  assert.equal((await f.status()).suspended, '')
  scanner.close()
})

function workerFixture(
  fetchImpl = async () => new Response(JSON.stringify({ verdict: 'neutral' }))
) {
  const values = {},
    prefs = { [STORAGE_KEYS.AUTO_DETECT]: true }
  let token = 'A'.repeat(43),
    calls = 0
  const storage = {
    session: {
      async get(key) {
        return { [key]: values[key] }
      },
      async set(next) {
        Object.assign(values, structuredClone(next))
      },
    },
    local: {
      async get() {
        return prefs
      },
    },
  }
  const readToken = async () => token
  const verify = createDemoHandler(
    'extension',
    storage.session,
    (...args) => {
      calls++
      return fetchImpl(...args)
    },
    readToken
  )
  let worker = createAutoScanWorker('extension', storage, readToken, verify)
  const status = () =>
    worker.handle({ type: AUTO_MESSAGE, action: 'status' }, sender)
  return {
    values,
    prefs,
    storage,
    verify,
    status,
    calls: () => calls,
    token(value) {
      token = value
    },
    worker: () => worker,
    restart() {
      worker = createAutoScanWorker('extension', storage, readToken, verify)
    },
    async send(text = post(1).innerText, who = sender) {
      const state = await status()
      return worker.handle(
        {
          type: AUTO_MESSAGE,
          action: 'verify',
          text,
          revision: state.revision,
        },
        who
      )
    },
  }
}
test('worker credencial disponible no consume red; ausencia, preferencia y remitentes bloquean envío', async () => {
  const f = workerFixture()
  assert.equal((await f.status()).available, true)
  assert.equal(f.calls(), 0)
  f.token(undefined)
  assert.equal((await f.send()).ok, false)
  f.token('A'.repeat(43))
  f.prefs[STORAGE_KEYS.AUTO_DETECT] = false
  assert.equal((await f.send()).ok, false)
  f.prefs[STORAGE_KEYS.AUTO_DETECT] = true
  assert.equal(
    (await f.send(post(1).innerText, { ...sender, frameId: 1 })).ok,
    false
  )
  assert.equal(f.calls(), 0)
})
test('reactivación explícita no evita remitente, credencial, preferencia ni concurrencia', async () => {
  const wait = deferred()
  const f = workerFixture(async () => {
    await wait.promise
    return new Response('{}')
  })
  const resume = (who = sender) =>
    f.worker().handle({ type: AUTO_MESSAGE, action: 'resume' }, who)
  assert.equal((await resume({ ...sender, frameId: 1 })).ok, false)
  f.token(undefined)
  assert.equal((await resume()).ok, false)
  f.token('A'.repeat(43))
  f.prefs[STORAGE_KEYS.AUTO_DETECT] = false
  assert.equal((await resume()).ok, false)
  f.prefs[STORAGE_KEYS.AUTO_DETECT] = true
  const running = f.send()
  while (!f.calls()) await settle()
  assert.equal((await resume()).ok, false)
  wait.resolve()
  await running
  assert.equal((await resume()).ok, true)
  assert.equal(f.calls(), 1)
})
test('worker usa Bearer, una solicitud global, hash normalizado y deduplicación tras reinicio', async () => {
  const pending = deferred()
  const f = workerFixture(async (_url, options) => {
    assert.equal(options.headers.Authorization, 'Bearer ' + 'A'.repeat(43))
    await pending.promise
    return new Response(JSON.stringify({ verdict: 'neutral' }))
  })
  const first = f.send()
  while (!f.calls()) await settle()
  assert.equal(
    (await f.send(post(2).innerText, { ...sender, tab: { id: 2 } })).code,
    'busy'
  )
  pending.resolve()
  assert.equal((await first).ok, true)
  assert.equal(
    (await f.send(post(1).innerText.replaceAll(' ', '  '))).code,
    'duplicate'
  )
  f.restart()
  assert.equal((await f.send()).code, 'duplicate')
  assert.equal(f.calls(), 1)
  assert.equal(JSON.stringify(f.values).includes('afirmación'), false)
  assert.equal(JSON.stringify(f.values).includes('A'.repeat(43)), false)
})
for (const code of [401, 403, 429, 500, 503]) {
  test('worker suspende globalmente y no reintenta HTTP ' + code, async () => {
    const f = workerFixture(
      async () => new Response('PRIVATE_ERROR', { status: code })
    )
    const reply = await f.send()
    assert.equal(reply.code, 'suspended')
    assert.equal(JSON.stringify(reply).includes('PRIVATE_ERROR'), false)
    await f.send(post(2).innerText)
    f.restart()
    await f.send(post(3).innerText)
    assert.equal(f.calls(), 1)
    assert.ok((await f.status()).suspended)
  })
}
test('cancelación aborta fetch, no libera concurrencia antes de terminar y bloquea respuesta obsoleta', async () => {
  const pending = deferred()
  let signal
  const f = workerFixture(async (_url, options) => {
    signal = options.signal
    await pending.promise
    return new Response('{}')
  })
  const request = f.send()
  while (!f.calls()) await settle()
  await f.worker().handle({ type: AUTO_MESSAGE, action: 'cancel' }, sender)
  assert.equal(signal.aborted, true)
  assert.equal((await f.send(post(2).innerText)).code, 'busy')
  pending.resolve()
  assert.equal((await request).code, 'suspended')
  assert.ok((await f.status()).suspended)
})
test('fallo al persistir intentos y marcador inFlight previo detienen envío', async () => {
  const f = workerFixture()
  f.storage.session.set = async () => {
    throw new Error('storage')
  }
  assert.equal((await f.send()).ok, false)
  assert.equal(f.calls(), 0)
  const g = workerFixture()
  await g.status()
  g.values[AUTO_STATE_KEY] = { attempts: [], inFlight: true, suspended: '' }
  g.restart()
  assert.equal((await g.send()).ok, false)
  assert.equal(g.calls(), 0)
})
test('preferencias o cierre de sesión durante preparación impiden fetch', async () => {
  for (const kind of ['preference', 'logout']) {
    const f = workerFixture(),
      original = f.storage.session.set
    f.storage.session.set = async (values) => {
      await original(values)
      if (kind === 'preference') f.prefs[STORAGE_KEYS.AUTO_DETECT] = false
      else f.token(undefined)
    }
    assert.equal((await f.send()).ok, false)
    assert.equal(f.calls(), 0)
  }
})

test('cancelar antes de admitir invalida revisión; reactivación explícita no repite contenido', async () => {
  const f = workerFixture(async () => new Response('', { status: 503 }))
  const old = await f.status()
  await f.worker().handle({ type: AUTO_MESSAGE, action: 'cancel' }, sender)
  assert.equal(
    (
      await f.worker().handle(
        {
          type: AUTO_MESSAGE,
          action: 'verify',
          text: post(1).innerText,
          revision: old.revision,
        },
        sender
      )
    ).code,
    'stopped'
  )
  assert.equal(f.calls(), 0)
  await f.send()
  await f.worker().change(true)
  assert.equal((await f.status()).suspended, '')
  assert.equal((await f.send()).code, 'duplicate')
  assert.equal(f.calls(), 1)
})
test('solicitud manual interna conserva exclusión global; error de red no reintenta', async () => {
  const pending = deferred()
  const f = workerFixture(async () => {
    await pending.promise
    throw new Error('PRIVATE')
  })
  const manual = f.verify(
    { type: 'VERIFIKA_AZURE_VERIFY', text: post(1).innerText },
    sender
  )
  assert.equal((await f.send(post(2).innerText)).code, 'busy')
  pending.resolve()
  await manual
  assert.equal((await f.send(post(2).innerText)).code, 'suspended')
  await f.send(post(3).innerText)
  assert.equal(f.calls(), 2)
})
for (const hostname of ['x.com', 'facebook.com']) {
  test(`adaptador ${hostname}: IntersectionObserver, oclusión, visibilidad, eventos y limpieza sin red`, async (t) => {
    const original = new Map()
    const set = (key, value) => {
      original.set(key, Object.getOwnPropertyDescriptor(globalThis, key))
      Object.defineProperty(globalThis, key, {
        configurable: true,
        writable: true,
        value,
      })
    }
    t.after(() => {
      for (const [key, descriptor] of original) {
        if (descriptor) Object.defineProperty(globalThis, key, descriptor)
        else Reflect.deleteProperty(globalThis, key)
      }
    })
    let time = 0,
      timer,
      observerCallback,
      occluded = false,
      disconnected = false
    const events = new Map(),
      observed = new Set(),
      messages = [],
      results = []
    const a = {
      ...post(1),
      nodeType: 1,
      tagName: 'DIV',
      closest: () => null,
      matches: (selector) => selector === '[data-testid="tweetText"]',
      get childNodes() {
        return [{ nodeType: 3, nodeValue: this.innerText }]
      },
      isConnected: true,
      parentElement: null,
      getBoundingClientRect: () => ({
        top: 10,
        bottom: 200,
        left: 10,
        right: 400,
        width: 390,
        height: 190,
      }),
      contains: () => false,
    }
    const nodes = []
    let hit = a
    const doc = {
      hidden: false,
      querySelectorAll: (selector) => {
        if (hostname === 'x.com' && selector === 'article [lang]') return []
        assert.equal(selector, candidateSelector(hostname))
        return nodes
      },
      elementFromPoint: () => (occluded ? {} : hit),
      addEventListener: (name, fn) => events.set(name, fn),
      removeEventListener: (name) => events.delete(name),
    }
    set('document', doc)
    set('location', { hostname })
    set('window', {
      addEventListener: (name, fn) => events.set(name, fn),
      removeEventListener: (name) => events.delete(name),
    })
    set('innerWidth', 1000)
    set('innerHeight', 800)
    set('getComputedStyle', () => ({
      display: 'block',
      visibility: 'visible',
      opacity: '1',
    }))
    set('performance', { now: () => time })
    set('setInterval', (fn) => {
      timer = fn
      return 1
    })
    set('clearInterval', () => {
      timer = null
    })
    set(
      'IntersectionObserver',
      class {
        constructor(fn) {
          observerCallback = fn
        }
        observe(node) {
          observed.add(node)
        }
        unobserve(node) {
          observed.delete(node)
        }
        disconnect() {
          disconnected = true
        }
      }
    )
    set('chrome', {
      runtime: {
        id: 'extension',
        onMessage: {
          addListener: (fn) => events.set('message', fn),
          removeListener: () => events.delete('message'),
        },
        async sendMessage(message) {
          messages.push(message)
          return message.action === 'status'
            ? {
                ok: true,
                available: true,
                enabled: true,
                suspended: '',
                busy: false,
                revision: '1',
                sensitivity: 'medium',
              }
            : { ok: true, result: {} }
        },
      },
    })
    const close = startAzureScan({
      onResult: (...args) => results.push(args),
      onState() {},
      onClear() {},
    })
    await settle()
    assert.equal(observed.size, 0)
    nodes.push(a) // X inserts its feed after content-script initialization.
    timer()
    await settle()
    assert.equal(observed.has(a), true)
    time = 3000
    timer()
    await settle()
    assert.equal(results.length, 0) // Geometry alone is insufficient without intersection.
    observerCallback([
      {
        target: a,
        isIntersecting: true,
        intersectionRect: { width: 390, height: 190 },
      },
    ])
    timer()
    await settle()
    time = 4000
    occluded = true
    timer()
    await settle()
    time = 5000
    occluded = false
    timer()
    await settle()
    time = 6999
    timer()
    await settle()
    assert.equal(results.length, 0)
    time = 7000
    timer()
    await settle()
    assert.equal(results.length, 1)
    const b = {
      ...a,
      innerText: post('SPA replacement').innerText,
      childNodes: [
        { nodeType: 3, nodeValue: post('SPA replacement').innerText },
      ],
    }
    nodes.splice(0, 1, b)
    hit = b
    time = 7100
    timer()
    await settle()
    assert.equal(observed.has(a), false)
    assert.equal(observed.has(b), true)
    observerCallback([
      {
        target: b,
        isIntersecting: true,
        intersectionRect: { width: 390, height: 190 },
      },
    ])
    timer()
    await settle()
    time = 9100
    timer()
    await settle()
    assert.equal(results.length, 2)
    events.get('pageshow')()
    await settle()
    time = 9500
    timer()
    await settle()
    assert.equal(results.length, 2) // A restored page needs fresh IO evidence.
    doc.hidden = true
    events.get('visibilitychange')()
    time = 10000
    timer()
    await settle()
    assert.equal(results.length, 2)
    close()
    assert.equal(timer, null)
    assert.equal(disconnected, true)
    assert.equal(events.size, 0)
  })
}

test('popup Azure conserva credenciales y expone desactivación del escaneo', async () => {
  const result = await build({
    configFile: false,
    publicDir: false,
    envDir: false,
    envPrefix: [],
    logLevel: 'silent',
    plugins: [react()],
    define: { 'import.meta.env.VITE_AZURE_DEMO': JSON.stringify('true') },
    build: {
      write: false,
      minify: false,
      lib: { entry: 'src/popup/PopupApp.jsx', formats: ['cjs'] },
      rollupOptions: { external: (_id, importer) => !!importer },
    },
  })
  const code = (Array.isArray(result) ? result : [result])
    .flatMap((item) => item.output)
    .find((item) => item.type === 'chunk').code
  let index = 0
  const writes = [],
    jsx = (type, props) => ({ type, props })
  const modules = {
    react: {
      useState: (initial) => [
        index++ === 0 ? 'settings' : index === 6 ? true : initial,
        () => {},
      ],
      useEffect() {},
    },
    'react/jsx-runtime': { jsx, jsxs: jsx },
    '../lib/storage': { storageSet: async (...args) => writes.push(args) },
    '../lib/storageKeys': {
      STORAGE_KEYS,
      DEFAULT_SETTINGS: { autoDetect: true, sensitivity: 'medium' },
    },
  }
  const module = { exports: {} }
  vm.runInNewContext(code, {
    module,
    exports: module.exports,
    require: (id) => modules[id] || id,
  })
  const Component = module.exports.default ?? module.exports
  const tree = Component()
  const nodes = (item) =>
    item && typeof item === 'object'
      ? [item, ...[item.props?.children].flat(Infinity).flatMap(nodes)]
      : []
  const rendered = nodes(tree)
  assert.ok(rendered.some((item) => item.type === './DemoCredential.jsx'))
  const settings = rendered.find(
    (item) => typeof item.props?.onAutoDetectChange === 'function'
  )
  assert.ok(settings)
  await settings.props.onAutoDetectChange(false)
  assert.deepEqual(writes, [[STORAGE_KEYS.AUTO_DETECT, false]])
})
