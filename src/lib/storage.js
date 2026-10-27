const hasChromeStorage = typeof chrome !== 'undefined' && chrome.storage?.local

/**
 * Almacenamiento con la misma API en ambos contextos:
 *  - Dentro de la extensión (content script / popup / background): chrome.storage.local
 *  - En desarrollo normal (npm run dev, sin extensión cargada): localStorage
 * Así los componentes no necesitan saber en qué contexto corren.
 */
export async function storageGet(key, fallback = null) {
  if (hasChromeStorage) {
    const result = await chrome.storage.local.get(key)
    return key in result ? result[key] : fallback
  }
  try {
    const raw = localStorage.getItem(key)
    return raw === null ? fallback : JSON.parse(raw)
  } catch {
    return fallback
  }
}

export async function storageSet(key, value) {
  if (hasChromeStorage) {
    await chrome.storage.local.set({ [key]: value })
    return
  }
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // almacenamiento no disponible — se ignora silenciosamente
  }
}

export function onStorageChange(key, callback) {
  if (hasChromeStorage) {
    const listener = (changes, area) => {
      if (area === 'local' && changes[key]) {
        callback(changes[key].newValue)
      }
    }
    chrome.storage.onChanged.addListener(listener)
    return () => chrome.storage.onChanged.removeListener(listener)
  }
  const listener = (e) => {
    if (e.key === key) callback(e.newValue ? JSON.parse(e.newValue) : null)
  }
  window.addEventListener('storage', listener)
  return () => window.removeEventListener('storage', listener)
}
