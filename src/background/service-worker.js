import { STORAGE_KEYS, DEFAULT_SETTINGS } from '../lib/storageKeys.js'

chrome.runtime.onInstalled.addListener(async () => {
  const existing = await chrome.storage.local.get([
    STORAGE_KEYS.AUTO_DETECT,
    STORAGE_KEYS.SENSITIVITY,
    STORAGE_KEYS.HISTORY,
  ])

  const defaults = {}
  if (existing[STORAGE_KEYS.AUTO_DETECT] === undefined) {
    defaults[STORAGE_KEYS.AUTO_DETECT] = DEFAULT_SETTINGS.autoDetect
  }
  if (existing[STORAGE_KEYS.SENSITIVITY] === undefined) {
    defaults[STORAGE_KEYS.SENSITIVITY] = DEFAULT_SETTINGS.sensitivity
  }
  if (existing[STORAGE_KEYS.HISTORY] === undefined) {
    defaults[STORAGE_KEYS.HISTORY] = []
  }

  if (Object.keys(defaults).length > 0) {
    await chrome.storage.local.set(defaults)
  }
})

// Refleja en el badge del ícono cuántas verificaciones hay en el historial
// del día (señal simple de actividad; no reemplaza el badge del botón flotante).
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local' || !changes[STORAGE_KEYS.HISTORY]) return
  const count = changes[STORAGE_KEYS.HISTORY].newValue?.length ?? 0
  chrome.action.setBadgeText({ text: count > 0 ? String(Math.min(count, 99)) : '' })
  chrome.action.setBadgeBackgroundColor({ color: '#D8432F' })
})