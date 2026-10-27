// Selectores genéricos de "algo parecido a una publicación", sin depender
// de la estructura interna de cada red social (que cambia seguido).
const POST_SELECTOR = 'article, [role="article"], [data-testid*="post" i]'

/**
 * Recorre el DOM buscando publicaciones cuyo texto sea nuevo o haya cambiado
 * desde la última revisión (usa un WeakMap externo: elemento -> último texto
 * visto). Esto es importante porque varias redes sociales cargan el texto de
 * forma progresiva — una publicación puede aparecer vacía al principio y
 * completarse un segundo después; con un WeakMap la volvemos a evaluar
 * cuando eso pasa, en vez de darla por "ya revisada" con el texto vacío.
 */
export function findNewPosts(trackedElements) {
  const candidates = document.querySelectorAll(POST_SELECTOR)
  const fresh = []
  for (const el of candidates) {
    const text = el.innerText?.trim()
    if (!text) continue // todavía no carga contenido, se reintenta el próximo ciclo

    const lastSeenText = trackedElements.get(el)
    if (lastSeenText === text) continue // sin cambios desde la última revisión

    trackedElements.set(el, text)
    fresh.push({ element: el, text })
  }
  return fresh
}

/**
 * Encuentra la publicación visible más cercana al centro vertical del
 * viewport, para la verificación manual forzada por el usuario.
 *
 * No usa un solo punto (document.elementFromPoint) a propósito: si la
 * publicación no está exactamente centrada en pantalla en el momento del
 * clic, un solo punto puede caer sobre un espacio vacío o un elemento
 * distinto y no encontrar nada. En cambio, revisa todas las publicaciones
 * visibles y elige la que esté objetivamente más cerca del centro.
 */
export function findFocusedPost() {
  const candidates = document.querySelectorAll(POST_SELECTOR)
  const viewportCenter = window.innerHeight / 2

  let best = null
  let bestDistance = Infinity

  for (const el of candidates) {
    const rect = el.getBoundingClientRect()
    if (rect.bottom < 0 || rect.top > window.innerHeight) continue // fuera de pantalla

    const elCenter = rect.top + rect.height / 2
    const distance = Math.abs(elCenter - viewportCenter)
    if (distance < bestDistance) {
      bestDistance = distance
      best = el
    }
  }

  const text = best?.innerText?.trim()
  return text ? { element: best, text } : null
}
