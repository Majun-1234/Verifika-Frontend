import test from 'node:test'
import assert from 'node:assert/strict'
import { xPostCandidates, readXPost } from '../src/content/xPostExtraction.js'
import { createVisibleScan } from '../src/content/azureAutoScan.js'

// Minimal DOM tree with browser-like descendant/ancestor selectors. Synthetic
// text only; no test runner dependency or interaction with a real social feed.
function element(tag, attrs = {}, children = []) {
  const node = {
    nodeType: 1,
    tagName: tag.toUpperCase(),
    attrs,
    parentElement: null,
    visible: true,
    childNodes: children.map((c) =>
      typeof c === 'string' ? { nodeType: 3, nodeValue: c } : c
    ),
    hasAttribute(key) {
      return Object.hasOwn(this.attrs, key)
    },
    matches(selector) {
      return selector.split(',').some((part) => {
        const s = part.trim()
        const attr = /^\[([^=\]]+)(?:="([^"]*)")?\]$/.exec(s)
        return attr
          ? this.hasAttribute(attr[1]) &&
              (attr[2] === undefined || this.attrs[attr[1]] === attr[2])
          : this.tagName.toLowerCase() === s
      })
    },
    closest(selector) {
      for (let n = this; n; n = n.parentElement)
        if (n.matches(selector)) return n
      return null
    },
    querySelectorAll(selector) {
      const result = []
      for (const child of this.childNodes)
        if (child.nodeType === 1) {
          if (
            selector === 'article [lang]'
              ? child.hasAttribute('lang') &&
                child.parentElement?.closest('article')
              : child.matches(selector)
          )
            result.push(child)
          result.push(...child.querySelectorAll(selector))
        }
      return result
    },
  }
  for (const child of node.childNodes) child.parentElement = node
  return node
}
const claim =
  'El convenio colectivo incluye bonos de $13,5 millones e ingresos mínimos de $1,3 millones.'
const visible = (node) => node.visible
function fixture(t, original = null) {
  t.mock.method(globalThis, 'getComputedStyle', () => ({
    display: 'block',
    visibility: 'visible',
    opacity: '1',
  }))
  const body = element('div', { lang: 'es' }, [
    claim,
    element('button', {}, ['Responder']),
    element('time', {}, ['12:34']),
    element('span', { hidden: '' }, ['Metadato oculto']),
  ])
  const duplicate = element('div', { lang: 'es' }, [claim])
  const article = element('article', {}, [
    element('header', {}, [
      element('span', { lang: 'es' }, ['Nombre de usuario sintético']),
    ]),
    element('a', { href: '/user' }, [
      element('span', { lang: 'es' }, ['Alias sintético']),
    ]),
    ...(original ? [original] : []),
    body,
    duplicate,
    element('div', { role: 'toolbar' }, [
      element('span', { lang: 'es' }, ['Compartir publicación']),
    ]),
  ])
  return { body, duplicate, article, doc: element('main', {}, [article]) }
}
// Node has no CSS engine; install just the property that t.mock restores.
if (!globalThis.getComputedStyle) globalThis.getComputedStyle = () => ({})

test('X sin testid: cuerpo lang, sin nombres, controles, metadatos ni duplicados', (t) => {
  const f = fixture(t)
  assert.deepEqual(xPostCandidates(f.doc), [f.body, f.duplicate])
  assert.equal(readXPost(f.body, visible), claim)
  assert.equal(readXPost(f.duplicate, visible), '')
})
test('original válido tiene prioridad; original vacío permite alternativa', (t) => {
  const original = element('div', { 'data-testid': 'tweetText' }, [claim])
  const f = fixture(t, original)
  assert.equal(readXPost(original, visible), claim)
  assert.equal(readXPost(f.body, visible), '')
  original.childNodes = []
  assert.equal(readXPost(f.body, visible), claim)
})
test('lang anidado no duplica; enlaces dentro del cuerpo permanecen', (t) => {
  const f = fixture(t)
  const inner = element('span', { lang: 'es' }, [' con fuentes'])
  const link = element('a', { href: 'https://example.test' }, [' consultables'])
  f.body.childNodes.push(inner, link)
  inner.parentElement = link.parentElement = f.body
  assert.ok(!xPostCandidates(f.doc).includes(inner))
  assert.equal(readXPost(f.body, visible), claim + ' con fuentes consultables')
  f.body.visible = f.duplicate.visible = false
  assert.equal(readXPost(f.body, visible), '')
})
test('alternativa conserva permanencia, relectura y deduplicación al recrear nodos', async (t) => {
  const f = fixture(t)
  let time = 0
  const sent = []
  const scan = createVisibleScan({
    candidates: () => xPostCandidates(f.doc),
    visible,
    hidden: () => false,
    now: () => time,
    readText: (node) => readXPost(node, visible),
    onClear() {},
    onState() {},
    onResult() {},
    request: async (message) => {
      if (message.action === 'status')
        return {
          ok: true,
          available: true,
          enabled: true,
          revision: '1',
          sensitivity: 'medium',
        }
      sent.push(message)
      return { ok: true, result: {} }
    },
  })
  const tick = async (n) => {
    time = n
    await scan.tick()
    await new Promise((resolve) => setImmediate(resolve))
  }
  await tick(0)
  await tick(1999)
  assert.equal(sent.length, 0)
  await tick(2000)
  assert.equal(sent.length, 1)
  assert.equal(sent[0].text, claim)
  f.article.childNodes = []
  const recreated = element('div', { lang: 'es' }, [claim])
  recreated.parentElement = f.article
  f.article.childNodes.push(recreated)
  await tick(3000)
  await tick(5000)
  assert.equal(sent.length, 1)
  scan.close()
})
