import { AUTO_SCAN, normalizePost } from '../lib/autoScanPolicy.js'

const ORIGINAL = '[data-testid="tweetText"]'
const EXCLUDED =
  'header, footer, nav, button, time, input, textarea, select, script, style, [role="button"], [role="toolbar"], [role="menu"], [aria-hidden="true"], [hidden], [data-testid="User-Name"], [data-testid="UserName"]'

function isBodyNode(node) {
  const article = node.closest('article')
  if (!article || node === article || node.closest(EXCLUDED)) return false
  // A language-marked profile name/link is not the post body. Links *within*
  // an accepted body remain part of the claim (e.g. hashtags or cited URLs).
  if (node.closest('a, [role="link"]')) return false
  for (
    let parent = node.parentElement;
    parent && parent !== article;
    parent = parent.parentElement
  )
    if (parent.hasAttribute('lang') || parent.matches(ORIGINAL)) return false
  return true
}

export function xPostCandidates(doc) {
  return [
    ...new Set([
      ...doc.querySelectorAll(ORIGINAL),
      ...[...doc.querySelectorAll('article [lang]')].filter(isBodyNode),
    ]),
  ]
}

function bodyText(node) {
  function visit(current) {
    if (current.nodeType === 3) return current.nodeValue || ''
    if (current.nodeType !== 1) return ''
    if (
      current.matches(EXCLUDED) ||
      (current !== node && current.matches('article'))
    )
      return ''
    const style = getComputedStyle(current)
    if (
      style.display === 'none' ||
      style.visibility !== 'visible' ||
      Number(style.opacity) === 0
    )
      return ''
    const text = [...current.childNodes].map(visit).join('')
    return /^(DIV|P|BR|LI)$/.test(current.tagName) ? ` ${text} ` : text
  }
  return normalizePost(visit(node))
}

const valid = (text) =>
  text.length >= AUTO_SCAN.minLength && text.length <= AUTO_SCAN.maxLength

// Called only after visibility checks. No cached text survives DOM changes;
// the same reader is used again immediately before sending.
export function readXPost(node, visible) {
  const article = node.closest('article')
  if (node.matches(ORIGINAL)) return bodyText(node)
  if (!isBodyNode(node) || !visible(node)) return ''
  // Original selectors take priority within each article, not across the feed.
  for (const original of article.querySelectorAll(ORIGINAL))
    if (
      original.closest('article') === article &&
      visible(original) &&
      valid(bodyText(original))
    )
      return ''
  // Admit one language body per article. Nested/translated duplicates and quoted
  // articles must not concatenate names, metadata or duplicate publication text.
  for (const candidate of article.querySelectorAll('[lang]')) {
    if (
      candidate.closest('article') !== article ||
      !isBodyNode(candidate) ||
      !visible(candidate)
    )
      continue
    const text = bodyText(candidate)
    if (valid(text)) return candidate === node ? text : ''
  }
  return ''
}
