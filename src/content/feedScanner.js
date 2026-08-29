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
 * Encuentra la publicación visible más cercana al centro de la pantalla,
 * para la verificación manual forzada por el usuario.
 */
export function findFocusedPost() {
  const centerEl = document.elementFromPoint(window.innerWidth / 2, window.innerHeight / 2)
  const post = centerEl?.closest(POST_SELECTOR)
  const text = post?.innerText?.trim()
  return text ? { element: post, text } : null
}