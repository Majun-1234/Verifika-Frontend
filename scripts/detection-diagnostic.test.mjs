import test from 'node:test'
import assert from 'node:assert/strict'
import {
  createDetectionDiagnostic,
  countCandidateSelectors,
  createFacebookDiagnostic,
} from '../src/content/detectionDiagnostic.js'

test('Facebook: huella normaliza sólo espacios y conserva palabras, caso y puntuación', async () => {
  const scan = createFacebookDiagnostic('facebook.com')
  const run = (text) => scan({ querySelectorAll: () => [{ innerText: text }] })
  assert.equal((await run('Urgente: texto sintético.')).detected, 1)
  assert.equal((await run('Urgente: texto sintético.')).duplicates, 1)
  const equivalent = await run('  Urgente:\n texto\t  sintético.  ')
  assert.deepEqual(equivalent, {
    detected: 1,
    suspicious: 1,
    latest: 0,
    duplicates: 2,
  })
  assert.equal((await run('urgente: texto sintético.')).detected, 2)
  assert.equal((await run('Urgente: texto sintético!')).detected, 3)
  assert.equal((await run('Urgente: otro texto.')).detected, 4)
})

test('Facebook: diez minutos exactos, duplicados no renuevan el plazo', async () => {
  let time = 0
  const scan = createFacebookDiagnostic('facebook.com', () => time)
  const run = () =>
    scan({ querySelectorAll: () => [{ innerText: 'Texto de expiración.' }] })
  assert.equal((await run()).detected, 1)
  time = 599999
  assert.equal((await run()).duplicates, 1)
  time = 600000
  assert.equal((await run()).detected, 2)
  time = 1200001
  assert.equal((await run()).detected, 3)
})

test('Facebook: máximo 500 huellas, expulsa la más antigua sin renovarla', async () => {
  const scan = createFacebookDiagnostic('facebook.com', () => 0)
  const run = (index) =>
    scan({
      querySelectorAll: () => [{ innerText: `Contenido sintético ${index}` }],
    })
  for (let i = 0; i < 500; i++) await run(i)
  assert.equal((await run(0)).duplicates, 1)
  assert.equal((await run(500)).detected, 501)
  assert.equal((await run(499)).duplicates, 2)
  assert.equal((await run(0)).detected, 502)
})

test('Facebook: exclusión de ciclos simultáneos y duplicados dentro del lote', async () => {
  const scan = createFacebookDiagnostic('facebook.com')
  const scope = {
    querySelectorAll: () => [
      { innerText: 'Texto repetido.' },
      { innerText: 'Texto repetido.' },
    ],
  }
  const first = scan(scope)
  assert.equal(await scan(scope), null)
  assert.deepEqual(await first, {
    detected: 1,
    suspicious: 0,
    latest: 1,
    duplicates: 1,
  })
  assert.equal((await scan(scope)).detected, 1)
})

test('Facebook: un error no deja bloqueado el siguiente ciclo', async () => {
  const scan = createFacebookDiagnostic('facebook.com')
  await assert.rejects(
    scan({
      querySelectorAll() {
        throw new Error('simulado')
      },
    }),
    /simulado/
  )
  assert.equal((await scan({ querySelectorAll: () => [] })).detected, 0)
})

test('Facebook: deduplica nodos, filtra texto visible y detecta cambios sin hacer clic', async () => {
  const scan = createFacebookDiagnostic('www.facebook.com')
  const suspicious = {
    innerText: 'Urgente: información sintética para el diagnóstico. Ver más',
    click() {
      assert.fail('No debe ampliar textos')
    },
  }
  const ordinary = { innerText: 'Texto cotidiano sin señales del filtro.' }
  const empty = { innerText: '  ' }
  const scope = {
    querySelectorAll(selector) {
      assert.equal(
        selector,
        'div[data-ad-preview="message"], div[data-ad-comet-preview="message"]'
      )
      return [suspicious, suspicious, ordinary, empty]
    },
  }
  assert.deepEqual(await scan(scope), {
    detected: 2,
    suspicious: 1,
    latest: 2,
    duplicates: 0,
  })
  assert.deepEqual(await scan(scope), {
    detected: 2,
    suspicious: 1,
    latest: 0,
    duplicates: 0,
  })
  ordinary.innerText = 'Un estudio revela un hallazgo sintético.'
  assert.deepEqual(await scan(scope), {
    detected: 3,
    suspicious: 2,
    latest: 1,
    duplicates: 0,
  })
  empty.innerText = 'hola'
  assert.deepEqual(await scan(scope), {
    detected: 4,
    suspicious: 2,
    latest: 1,
    duplicates: 0,
  })
  assert.ok(
    Object.values(await scan(scope)).every((value) => typeof value === 'number')
  )
})

test('Facebook: ámbito estricto y estado separado entre sesiones', async () => {
  for (const host of [
    'instagram.com',
    'x.com',
    'tiktok.com',
    'notfacebook.com',
    'facebook.com.example.org',
  ]) {
    assert.equal(createFacebookDiagnostic(host), null)
  }
  const scope = {
    querySelectorAll: () => [
      { innerText: 'Texto sintético para comprobar una sesión nueva.' },
    ],
  }
  assert.equal(
    (await createFacebookDiagnostic('facebook.com')(scope)).detected,
    1
  )
  assert.equal(
    (await createFacebookDiagnostic('facebook.com')(scope)).detected,
    1
  )
})

test('Facebook experimental no altera los contadores genéricos', async () => {
  const previous = globalThis.document
  globalThis.document = {
    querySelectorAll(selector) {
      if (selector === 'article, [role="article"], [data-testid*="post" i]')
        return []
      return [{ innerText: 'Urgente: noticia sintética para probar Facebook.' }]
    },
  }
  try {
    const generic = createDetectionDiagnostic()
    const before = await generic()
    assert.deepEqual(await createFacebookDiagnostic('facebook.com')(), {
      detected: 1,
      suspicious: 1,
      latest: 1,
      duplicates: 0,
    })
    assert.deepEqual(await generic(), before)
  } finally {
    globalThis.document = previous
  }
})

test('candidatos por dominio: sólo cantidades, sin leer nodos ni acumular', () => {
  const groups = [
    [
      'www.facebook.com',
      [
        'div[data-ad-preview="message"]',
        'div[data-ad-comet-preview="message"]',
      ],
    ],
    [
      'tiktok.com',
      [
        '[data-e2e="video-desc"]',
        '[data-e2e^="desc-span"]',
        '[data-e2e="multiline-text-content"]',
      ],
    ],
  ]
  for (const [host, selectors] of groups) {
    let size = 3
    const queried = []
    const scope = {
      querySelectorAll(selector) {
        queried.push(selector)
        // Cualquier acceso a un elemento (incluido su texto) hace fallar la prueba.
        return new Proxy(
          {},
          {
            get(_target, key) {
              assert.equal(key, 'length')
              return size
            },
          }
        )
      },
    }
    assert.deepEqual(
      countCandidateSelectors(host, scope),
      selectors.map((selector) => ({ selector, count: 3 }))
    )
    assert.deepEqual(queried, selectors)
    size = 0
    assert.deepEqual(
      countCandidateSelectors(host, scope),
      selectors.map((selector) => ({ selector, count: 0 }))
    )
  }
})

test('sin candidatos en otras plataformas o dominios parecidos', () => {
  const scope = {
    querySelectorAll() {
      assert.fail('No debe consultar candidatos')
    },
  }
  for (const host of [
    'instagram.com',
    'x.com',
    'twitter.com',
    'notfacebook.com',
    'facebook.com.example.org',
    'tiktok.com.example.org',
  ]) {
    assert.deepEqual(countCandidateSelectors(host, scope), [])
  }
})

test('los candidatos no se incorporan a las estadísticas originales', async () => {
  const previous = globalThis.document
  globalThis.document = {
    querySelectorAll(selector) {
      if (selector === 'article, [role="article"], [data-testid*="post" i]')
        return []
      return { length: 10 }
    },
  }
  try {
    const scan = createDetectionDiagnostic()
    const before = await scan()
    assert.equal(countCandidateSelectors('facebook.com')[0].count, 10)
    assert.equal(countCandidateSelectors('www.tiktok.com')[0].count, 10)
    assert.deepEqual(await scan(), before)
    assert.deepEqual(before, {
      detected: 0,
      suspicious: 0,
      repeated: 0,
      latest: 0,
    })
  } finally {
    globalThis.document = previous
  }
})

test('detector real: nodos intactos, texto cambiado, recreado y filtro medio', async () => {
  const previous = globalThis.document
  let nodes = [
    { innerText: 'Una publicación cotidiana sin señales.' },
    { innerText: 'Urgente: información sintética para probar el filtro.' },
  ]
  globalThis.document = {
    querySelectorAll(selector) {
      assert.equal(
        selector,
        'article, [role="article"], [data-testid*="post" i]'
      )
      return nodes
    },
  }
  try {
    const scan = createDetectionDiagnostic()
    assert.deepEqual(await scan(), {
      detected: 2,
      suspicious: 1,
      repeated: 0,
      latest: 2,
    })
    assert.deepEqual(await scan(), {
      detected: 2,
      suspicious: 1,
      repeated: 0,
      latest: 0,
    })
    nodes = [{ innerText: nodes[1].innerText }]
    assert.deepEqual(await scan(), {
      detected: 3,
      suspicious: 2,
      repeated: 1,
      latest: 1,
    })
    nodes[0].innerText = 'Otro texto cotidiano sin ninguna señal.'
    assert.deepEqual(await scan(), {
      detected: 4,
      suspicious: 2,
      repeated: 1,
      latest: 1,
    })
    nodes.push({ innerText: '  ' })
    assert.equal((await scan()).latest, 0)
    // No devuelve textos, nodos ni huellas a la interfaz.
    assert.ok(
      Object.values(await scan()).every((value) => typeof value === 'number')
    )
  } finally {
    globalThis.document = previous
  }
})

test('no solapa ciclos; memoria independiente entre sesiones', async () => {
  const previous = globalThis.document
  globalThis.document = {
    querySelectorAll: () => [
      { innerText: 'Urgente: texto de prueba exclusivamente sintético.' },
    ],
  }
  try {
    const scan = createDetectionDiagnostic()
    const pending = scan()
    assert.equal(await scan(), null)
    await pending
    assert.equal((await scan()).repeated, 1)
    assert.equal((await createDetectionDiagnostic()()).repeated, 0)
  } finally {
    globalThis.document = previous
  }
})
