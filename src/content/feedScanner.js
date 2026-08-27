// Selectores genéricos de "algo parecido a una publicación", sin depender
// de la estructura interna de cada red social (que cambia seguido).
const POST_SELECTOR = 'article, [role="article"], [data-testid*="post" i]'

/**
 * Recorre el DOM buscando publicaciones no analizadas todavía y devuelve
 * las que no se han visto antes (usa un WeakSet externo para no repetir).
 */
export function findNewPosts(seenElements) {
  const candidates = document.querySelectorAll(POST_SELECTOR)
  const fresh = []
  for (const el of candidates) {
    if (seenElements.has(el)) continue
    seenElements.add(el)
    const text = el.innerText?.trim()
    if (text) fresh.push({ element: el, text })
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