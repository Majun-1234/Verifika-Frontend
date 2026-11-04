import { STORAGE_KEYS } from './storageKeys.js'
import { restrictAzureStorage } from './trustedStorage.js'

const azure = import.meta.env?.VITE_AZURE_DEMO === 'true'
const azureContent =
  azure && globalThis.location?.protocol !== 'chrome-extension:'
async function storageMessage(message) {
  const reply = await chrome.runtime.sendMessage(message)
  if (!reply?.ok) throw new Error('Almacenamiento no disponible.')
  return reply
}
export async function appendHistory(entry) {
  if (azureContent) {
    await storageMessage({ type: 'VERIFIKA_AZURE_HISTORY_APPEND', entry })
    return
  }
  const current = await storageGet(STORAGE_KEYS.HISTORY, [])
  await storageSet(STORAGE_KEYS.HISTORY, [entry, ...current].slice(0, 100))
}

const hasChromeStorage = typeof chrome !== 'undefined' && chrome.storage?.local

/**
 * Almacenamiento con la misma API en ambos contextos:
 *  - Dentro de la extensión (content script / popup / background): chrome.storage.local
 *  - En desarrollo normal (npm run dev, sin extensión cargada): localStorage
 * Así los componentes no necesitan saber en qué contexto corren.
 */
export async function storageGet(key, fallback = null) {
  if (azureContent) {
    if (![STORAGE_KEYS.AUTO_DETECT, STORAGE_KEYS.SENSITIVITY].includes(key))
      throw new Error('Lectura no permitida.')
    const reply = await storageMessage({ type: 'VERIFIKA_AZURE_PREFERENCES' })
    return reply.preferences[key] ?? fallback
  }
  if (azure) await restrictAzureStorage()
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
  if (azureContent) throw new Error('Escritura no permitida.')
  if (azure) await restrictAzureStorage()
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
  if (azureContent) {
    if (![STORAGE_KEYS.AUTO_DETECT, STORAGE_KEYS.SENSITIVITY].includes(key))
      throw new Error('Suscripcion no permitida.')
    const listener = (message, sender) => {
      if (
        sender.id === chrome.runtime.id &&
        !sender.tab &&
        message?.type === 'VERIFIKA_AZURE_PREFERENCES_CHANGED'
      ) {
        const value = message.preferences?.[key]
        if (
          (key === STORAGE_KEYS.AUTO_DETECT && typeof value === 'boolean') ||
          (key === STORAGE_KEYS.SENSITIVITY &&
            ['low', 'medium', 'high'].includes(value))
        )
          callback(value)
      }
    }
    chrome.runtime.onMessage.addListener(listener)
    return () => chrome.runtime.onMessage.removeListener(listener)
  }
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
