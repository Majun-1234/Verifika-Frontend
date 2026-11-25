import {
  AUTO_MESSAGE,
  AUTO_SCAN,
  normalizePost,
} from '../lib/autoScanPolicy.js'
import { looksSuspicious } from '../lib/keywordFilter.js'
import { xPostCandidates, readXPost } from './xPostExtraction.js'

// Bound a missing Chrome reply; do not leave `checking` latched forever.
export async function requestScan(
  message,
  runtime = chrome.runtime,
  waitMs = message.action === 'verify' ? 75000 : 5000
) {
  let timer
  try {
    return await Promise.race([
      runtime.sendMessage(message),
      new Promise((_, reject) => {
        timer = setTimeout(
          () => reject(new Error('WORKER_UNAVAILABLE')),
          waitMs
        )
      }),
    ])
  } finally {
    clearTimeout(timer)
  }
}

export function candidateSelector(hostname) {
  const belongs = (site) => hostname === site || hostname.endsWith('.' + site)
  if (belongs('facebook.com'))
    return 'div[data-ad-preview="message"], div[data-ad-comet-preview="message"]'
  if (belongs('x.com') || belongs('twitter.com'))
    return '[data-testid="tweetText"]'
  if (belongs('instagram.com')) return 'article, [role="article"]'
  if (belongs('tiktok.com'))
    return '[data-e2e="video-desc"], [data-e2e="multiline-text-content"]'
  return null
}

// Pure controller: DOM, transport and monotonic clock are supplied by the adapter.
export function createVisibleScan({
  candidates,
  visible,
  hidden,
  now,
  request,
  onResult,
  onState,
  onClear,
  readText = (element) => element.innerText || '',
}) {
  const dwell = new Map(),
    attempted = new Set()
  let queue = [],
    active = null,
    closed = false,
    checking = false,
    epoch = 0
  let revision,
    halted = false,
    accepted = false
  const tell = (message, scanning = false) => onState(message, scanning)
  function invalidate() {
    epoch++
    queue = []
    dwell.clear()
    accepted = false
    if (!closed) onClear()
    if (active)
      void request({ type: AUTO_MESSAGE, action: 'cancel' }).catch(() => {})
  }
  function suspend(message) {
    halted = true
    invalidate()
    tell(
      message ||
        'Escaneo suspendido. Revisa el acceso y la cuota antes de reactivarlo desde Configuración.'
    )
  }
  const eligible = (item) =>
    !hidden() &&
    visible(item.element) &&
    normalizePost(readText(item.element)) === item.text
  async function send(item, expectedRevision) {
    const ticket = epoch
    const operation = { item }
    active = operation
    try {
      const status = await request({ type: AUTO_MESSAGE, action: 'status' })
      if (closed || ticket !== epoch || hidden()) return
      if (!status.ok) {
        suspend('Escaneo suspendido: no se pudo comprobar el acceso.')
        return
      }
      if (
        !status.available ||
        !status.enabled ||
        status.suspended ||
        status.revision !== expectedRevision
      ) {
        invalidate()
        return
      }
      if (status.busy || !eligible(item)) return
      attempted.add(item.text)
      tell('Credencial disponible. Analizando publicación visible…', true)
      const reply = await request({
        type: AUTO_MESSAGE,
        action: 'verify',
        text: item.text,
        revision: status.revision,
      })
      if (closed || ticket !== epoch || hidden()) return
      // The worker already finished this request. Do not send a second cancel
      // that would race with an explicit recovery and invalidate its revision.
      if (active === operation) active = null
      if (!reply.ok) {
        if (['duplicate', 'busy'].includes(reply.code)) return
        suspend(
          reply.error ||
            'Escaneo suspendido por un error del servicio. No se reintentará automáticamente.'
        )
        return
      }
      accepted = true
      onResult(item.text, reply.result)
      tell('Acceso aceptado por el servidor en la última verificación.')
    } catch {
      if (!closed && ticket === epoch)
        suspend(
          'Escaneo suspendido: respuesta no confirmada. No se reintentará automáticamente.'
        )
    } finally {
      if (active === operation) active = null
    }
  }
  async function tick() {
    if (closed || checking || hidden()) return
    checking = true
    const ticket = epoch
    try {
      const status = await request({ type: AUTO_MESSAGE, action: 'status' })
      if (closed || ticket !== epoch || hidden()) return
      if (!status.ok) {
        suspend('Escaneo suspendido: no se pudo comprobar el acceso.')
        return
      }
      if (revision !== status.revision) {
        invalidate()
        revision = status.revision
        halted = false
      }
      if (status.suspended) {
        suspend(status.suspended)
        return
      }
      if (!status.available || !status.enabled) {
        invalidate()
        tell(
          !status.available
            ? 'Sin credencial disponible. Escaneo detenido.'
            : 'Escaneo desactivado por el usuario.'
        )
        return
      }
      if (halted) return
      if (attempted.size >= AUTO_SCAN.attemptLimit) {
        suspend('Límite local de intentos alcanzado. Escaneo suspendido.')
        return
      }
      queue = queue.filter(eligible)
      const current = new Set(candidates())
      // Counts only: never expose publication text, DOM nodes or credentials.
      const counts = { hidden: 0, length: 0, filtered: 0, dwelling: 0, seen: 0 }
      for (const node of dwell.keys())
        if (!current.has(node) || !visible(node)) dwell.delete(node)
      for (const element of current) {
        if (!visible(element)) {
          counts.hidden++
          continue
        }
        const text = normalizePost(readText(element))
        if (
          text.length < AUTO_SCAN.minLength ||
          text.length > AUTO_SCAN.maxLength
        ) {
          dwell.delete(element)
          counts.length++
          continue
        }
        if (!looksSuspicious(text, status.sensitivity)) {
          dwell.delete(element)
          counts.filtered++
          continue
        }
        let record = dwell.get(element)
        if (!record || record.text !== text) {
          record = { text, since: now() }
          dwell.set(element, record)
        }
        if (now() - record.since < AUTO_SCAN.visibleMs) {
          counts.dwelling++
          continue
        }
        if (
          attempted.has(text) ||
          queue.some((item) => item.text === text) ||
          active?.item.text === text
        ) {
          counts.seen++
          continue
        }
        if (queue.length < AUTO_SCAN.pendingLimit) queue.push({ element, text })
      }
      if (!active && !status.busy && queue.length)
        void send(queue.shift(), status.revision)
      else if (!active)
        tell(
          (accepted
            ? 'Acceso aceptado por el servidor en la última verificación.'
            : 'Credencial disponible; acceso aún no confirmado por el servidor.') +
            (current.size
              ? ' Escáner activo.'
              : ' Escáner activo, sin candidatos de texto; esperando DOM compatible.') +
            ` Candidatos: ${current.size}. No visibles u ocluidos: ${counts.hidden}. Longitud no admitida: ${counts.length}. Sin señales del filtro: ${counts.filtered}. Esperando permanencia: ${counts.dwelling}. Ya admitidos o en cola: ${counts.seen}. Pendientes: ${queue.length}. Worker ocupado: ${status.busy ? 'sí' : 'no'}.`
        )
    } catch {
      if (!closed && ticket === epoch)
        suspend('Escaneo suspendido: no se pudo comprobar el acceso.')
    } finally {
      checking = false
    }
  }
  return {
    tick,
    async resume() {
      invalidate()
      try {
        const result = await request({ type: AUTO_MESSAGE, action: 'resume' })
        if (closed) return
        if (!result?.ok) {
          suspend(result?.error || 'Reactivación no confirmada.')
          return
        }
        halted = false
        revision = result.revision
        tell(
          'Escáner reactivado explícitamente. Esperando publicaciones visibles nuevas.'
        )
        await tick()
      } catch {
        if (!closed)
          suspend(
            'Worker no disponible. Recarga la extensión y esta pestaña; reactivación no confirmada.'
          )
      }
    },
    leave(element) {
      dwell.delete(element)
      queue = queue.filter((item) => item.element !== element)
    },
    invalidate,
    visibilityChanged() {
      if (hidden()) {
        invalidate()
        tell('Pestaña oculta: escaneo suspendido.')
      }
    },
    close() {
      closed = true
      invalidate()
    },
    pendingCount: () => queue.length,
  }
}

export function startAzureScan(callbacks) {
  const selector = candidateSelector(location.hostname)
  const isX = selector === '[data-testid="tweetText"]'
  if (!selector || typeof IntersectionObserver !== 'function') {
    callbacks.onState(
      'Escaneo no disponible en esta página o navegador.',
      false
    )
    return () => {}
  }
  const observed = new Set(),
    intersecting = new Set()
  function visible(node) {
    if (!node.isConnected || !intersecting.has(node) || document.hidden)
      return false
    const rect = node.getBoundingClientRect()
    if (
      rect.width <= 0 ||
      rect.height <= 0 ||
      rect.bottom <= 0 ||
      rect.right <= 0 ||
      rect.top >= innerHeight ||
      rect.left >= innerWidth
    )
      return false
    for (let parent = node; parent; parent = parent.parentElement) {
      const style = getComputedStyle(parent)
      if (
        style.display === 'none' ||
        style.visibility !== 'visible' ||
        Number(style.opacity) === 0
      )
        return false
    }
    // Intersection alone does not detect an opaque dialog covering a post.
    const left = Math.max(0, rect.left),
      right = Math.min(innerWidth, rect.right)
    const top = Math.max(0, rect.top),
      bottom = Math.min(innerHeight, rect.bottom)
    return [0.25, 0.5, 0.75].some((fraction) => {
      const hit = document.elementFromPoint(
        left + (right - left) * fraction,
        top + (bottom - top) * fraction
      )
      return !!hit && (hit === node || node.contains(hit))
    })
  }
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (
          entry.isIntersecting &&
          entry.intersectionRect.width > 0 &&
          entry.intersectionRect.height > 0
        )
          intersecting.add(entry.target)
        else {
          intersecting.delete(entry.target)
          controller.leave(entry.target)
        }
      }
    },
    { threshold: 0 }
  )
  const controller = createVisibleScan({
    ...callbacks,
    visible,
    hidden: () => document.hidden,
    now: () => performance.now(),
    request: (message) => requestScan(message),
    ...(isX ? { readText: (node) => readXPost(node, visible) } : {}),
    candidates() {
      const nodes = new Set(
        isX ? xPostCandidates(document) : document.querySelectorAll(selector)
      )
      for (const node of observed)
        if (!nodes.has(node)) {
          observer.unobserve(node)
          observed.delete(node)
          intersecting.delete(node)
          controller.leave(node)
        }
      for (const node of nodes)
        if (!observed.has(node)) {
          observed.add(node)
          observer.observe(node)
        }
      return nodes
    },
  })
  const change = (message, sender) => {
    if (
      sender.id === chrome.runtime.id &&
      !sender.tab &&
      message?.type === 'VERIFIKA_AZURE_PREFERENCES_CHANGED'
    )
      controller.invalidate()
  }
  const visibility = () => controller.visibilityChanged()
  const pagehide = () => controller.invalidate()
  const pageshow = () => {
    // A restored page needs fresh IntersectionObserver notifications.
    observer.disconnect()
    observed.clear()
    intersecting.clear()
    controller.invalidate()
    void controller.tick()
  }
  const geometry = () => {
    for (const node of observed) if (!visible(node)) controller.leave(node)
  }
  chrome.runtime.onMessage.addListener(change)
  document.addEventListener('visibilitychange', visibility)
  window.addEventListener('pagehide', pagehide)
  window.addEventListener('pageshow', pageshow)
  window.addEventListener('scroll', geometry, true)
  window.addEventListener('resize', geometry)
  const timer = setInterval(() => void controller.tick(), AUTO_SCAN.pollMs)
  void controller.tick()
  const close = () => {
    clearInterval(timer)
    observer.disconnect()
    chrome.runtime.onMessage.removeListener(change)
    document.removeEventListener('visibilitychange', visibility)
    window.removeEventListener('pagehide', pagehide)
    window.removeEventListener('pageshow', pageshow)
    window.removeEventListener('scroll', geometry, true)
    window.removeEventListener('resize', geometry)
    controller.close()
  }
  close.resume = () => controller.resume()
  return close
}
