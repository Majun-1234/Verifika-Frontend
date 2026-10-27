import {
  createDetectionDiagnostic,
  countCandidateSelectors,
  createFacebookDiagnostic,
} from './detectionDiagnostic.js'

// Entrada independiente: no importa componentes, clientes HTTP ni almacenamiento.
const ROOT_ID = 'verifika-detection-diagnostic'
if (!document.getElementById(ROOT_ID)) {
  const root = document.createElement('div')
  root.id = ROOT_ID
  root.style.cssText =
    'all:initial;position:fixed;bottom:24px;right:24px;z-index:2147483647;'
  const shadow = root.attachShadow({ mode: 'open' })
  const panel = document.createElement('section')
  panel.style.cssText =
    'font:14px/1.5 system-ui;color:#16213b;background:white;border:2px solid #6954db;border-radius:12px;padding:14px;max-width:320px;box-shadow:0 4px 16px #0003;'
  const title = document.createElement('strong')
  title.textContent = 'Diagnóstico local: solo detección'
  const counts = document.createElement('div')
  counts.setAttribute('role', 'status')
  const note = document.createElement('div')
  note.textContent =
    'Filtro: medio. Acumulado por pestaña; sin verificaciones ni red. Repetidos: últimas 2000 huellas. Recarga para reiniciar.'
  panel.append(title, counts, note)
  const scanFacebook = createFacebookDiagnostic(location.hostname)
  const facebookCounts = document.createElement('div')
  facebookCounts.hidden = !scanFacebook
  facebookCounts.style.cssText =
    'margin-top:8px;border-top:1px solid #ddd;padding-top:8px;'
  panel.append(facebookCounts)
  const candidates = document.createElement('div')
  candidates.style.cssText =
    'margin-top:8px;border-top:1px solid #ddd;padding-top:8px;font-size:12px;overflow-wrap:anywhere;white-space:pre-line;'
  candidates.hidden = true
  panel.append(candidates)
  shadow.append(panel)
  document.documentElement.append(root)
  const scan = createDetectionDiagnostic()
  let timer
  const tick = async () => {
    if (scanFacebook) {
      try {
        const result = await scanFacebook()
        if (result)
          facebookCounts.textContent = `Facebook experimental · Detectadas: ${result.detected} · Cumplen filtro: ${result.suspicious} · Último ciclo: ${result.latest} · Descartadas por huella reciente: ${result.duplicates} (10 min; máximo 500 huellas). Texto visible posiblemente truncado; no se pulsa «Ver más». Estadística independiente, no sumar a genéricos.`
      } catch {
        facebookCounts.textContent =
          'Facebook experimental: estadísticas no disponibles.'
      }
    }
    // Un fallo de esta observación no detiene ni modifica el escaneo original.
    try {
      const snapshot = countCandidateSelectors(location.hostname)
      candidates.hidden = snapshot.length === 0
      candidates.textContent = snapshot.length
        ? 'Selectores candidatos · elementos actuales (no publicaciones)\n' +
          snapshot
            .map(({ selector, count }) => `${selector}: ${count}`)
            .join('\n')
        : ''
    } catch {
      candidates.hidden = false
      candidates.textContent = 'Contadores de candidatos no disponibles.'
    }
    try {
      const result = await scan()
      if (result)
        counts.textContent = `Genéricos · Detectadas: ${result.detected} · Cumplen filtro: ${result.suspicious} · Contenido repetido: ${result.repeated} · Último ciclo: ${result.latest}`
    } catch {
      counts.textContent =
        'Detección detenida por un error local. No se enviaron solicitudes.'
      clearInterval(timer)
    }
  }
  timer = setInterval(tick, 2500)
  void tick()
  // pagehide también se produce al entrar en bfcache; pageshow reanuda después.
  window.addEventListener('pagehide', () => clearInterval(timer))
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) {
      timer = setInterval(tick, 2500)
      void tick()
    }
  })
}
