import { findNewPosts } from './feedScanner.js'
import { looksSuspicious } from '../lib/keywordFilter.js'

// Experimento separado del detector genérico; sólo texto visible, quizá truncado.
export function createFacebookDiagnostic(
  hostname,
  now = () => performance.now(),
  onCandidate = () => {}
) {
  const host = hostname.toLowerCase()
  if (host !== 'facebook.com' && !host.endsWith('.facebook.com')) return null
  const seen = new WeakMap()
  const recent = new Map()
  let scanning = false
  let duplicates = 0
  let detected = 0
  let suspicious = 0
  return async function scanFacebook(scope = document) {
    if (scanning) return null
    scanning = true
    const expire = (time) => {
      for (const [hash, firstSeen] of recent) {
        if (time - firstSeen >= 600000) recent.delete(hash)
      }
    }
    try {
      expire(now())
      const nodes = new Set(
        scope.querySelectorAll(
          'div[data-ad-preview="message"], div[data-ad-comet-preview="message"]'
        )
      )
      let latest = 0
      for (const node of nodes) {
        const text = node.innerText?.trim()
        if (!text || seen.get(node) === text) continue
        const normalized = text.replace(/\s+/gu, ' ').trim()
        const digest = await crypto.subtle.digest(
          'SHA-256',
          new TextEncoder().encode(normalized)
        )
        const hash = Array.from(new Uint8Array(digest), (b) =>
          b.toString(16).padStart(2, '0')
        ).join('')
        const time = now()
        expire(time)
        seen.set(node, text)
        if (recent.has(hash)) {
          duplicates++
          continue // No renovar el instante del primer registro.
        }
        if (recent.size >= 500) recent.delete(recent.keys().next().value)
        recent.set(hash, time)
        latest++
        detected++
        if (looksSuspicious(text, 'medium')) {
          suspicious++
          onCandidate({ hash, text })
        }
      }
      return { detected, suspicious, latest, duplicates }
    } finally {
      scanning = false
    }
  }
}

// Instantánea independiente: sólo consulta cantidades, nunca textos de candidatos.
export function countCandidateSelectors(hostname, scope = document) {
  const host = hostname.toLowerCase()
  const belongsTo = (domain) => host === domain || host.endsWith('.' + domain)
  const selectors = belongsTo('facebook.com')
    ? ['div[data-ad-preview="message"]', 'div[data-ad-comet-preview="message"]']
    : belongsTo('tiktok.com')
      ? [
          '[data-e2e="video-desc"]',
          '[data-e2e^="desc-span"]',
          '[data-e2e="multiline-text-content"]',
        ]
      : []
  return selectors.map((selector) => ({
    selector,
    count: scope.querySelectorAll(selector).length,
  }))
}

// Sólo memoria de esta pestaña. El WeakMap original evita repetir nodos intactos.
// Las huellas permiten reconocer texto idéntico en nodos recreados, sin guardarlo.
export function createDetectionDiagnostic() {
  const elements = new WeakMap()
  const fingerprints = new Set()
  const totals = { detected: 0, suspicious: 0, repeated: 0 }
  let scanning = false
  return async function scan() {
    if (scanning) return null
    scanning = true
    try {
      const fresh = findNewPosts(elements)
      for (const { text } of fresh) {
        const digest = await crypto.subtle.digest(
          'SHA-256',
          new TextEncoder().encode(text)
        )
        const fingerprint = Array.from(new Uint8Array(digest), (b) =>
          b.toString(16).padStart(2, '0')
        ).join('')
        totals.detected++
        if (looksSuspicious(text, 'medium')) totals.suspicious++
        if (fingerprints.has(fingerprint)) totals.repeated++
        else {
          // Memoria acotada; las repeticiones anteriores a esta ventana no se reconocen.
          if (fingerprints.size >= 2000)
            fingerprints.delete(fingerprints.values().next().value)
          fingerprints.add(fingerprint)
        }
      }
      return { ...totals, latest: fresh.length }
    } finally {
      scanning = false
    }
  }
}
