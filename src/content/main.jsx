import { createRoot } from 'react-dom/client'
import ContentApp from './ContentApp.jsx'
import '../styles/tokens.css'

const ROOT_ID = 'verifika-extension-root'

async function mount() {
  if (document.getElementById(ROOT_ID)) return // evita doble inyección

  const host = document.createElement('div')
  host.id = ROOT_ID
  document.body.appendChild(host)

  // Shadow DOM: aísla nuestros estilos de los del sitio (y viceversa).
  const shadow = host.attachShadow({ mode: 'open' })

  // adoptedStyleSheets no pasa por el parser HTML, así que no lo bloquea
  // el CSP del sitio (a diferencia de <link> o <style> inyectados).
  try {
    const cssUrl = chrome.runtime.getURL('content-script.css')
    const cssText = await fetch(cssUrl).then((r) => r.text())
    const sheet = new CSSStyleSheet()
    sheet.replaceSync(cssText)
    shadow.adoptedStyleSheets = [sheet]
  } catch (err) {
    console.error('[Verifika] No se pudieron cargar los estilos:', err)
  }

  const mountPoint = document.createElement('div')
  shadow.appendChild(mountPoint)

  createRoot(mountPoint).render(<ContentApp />)
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', mount)
} else {
  mount()
}
