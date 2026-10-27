import { verifyClaim } from '../lib/apiClient.js'
import { STORAGE_KEYS, DEFAULT_SETTINGS } from '../lib/storageKeys.js'

chrome.runtime.onInstalled.addListener(async () => {
  const existing = await chrome.storage.local.get([
    STORAGE_KEYS.AUTO_DETECT,
    STORAGE_KEYS.SENSITIVITY,
    STORAGE_KEYS.HISTORY,
  ])

  const defaults = {}
  if (existing[STORAGE_KEYS.AUTO_DETECT] === undefined) {
    defaults[STORAGE_KEYS.AUTO_DETECT] =
      import.meta.env.VITE_LOCAL_EXTENSION === 'true'
        ? false
        : DEFAULT_SETTINGS.autoDetect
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
  chrome.action.setBadgeText({
    text: count > 0 ? String(Math.min(count, 99)) : '',
  })
  chrome.action.setBadgeBackgroundColor({ color: '#D8432F' })
})
// Solo la compilacion local habilita este puente; no acepta URLs del mensaje.
if (import.meta.env.VITE_LOCAL_EXTENSION === 'true') {
  let pending = false
  chrome.runtime.onMessage.addListener((message, sender, respond) => {
    if (message?.type !== 'VERIFIKA_LOCAL_VERIFY') return
    if (
      sender.id !== chrome.runtime.id ||
      !sender.tab ||
      import.meta.env.VITE_API_BASE_URL !== 'http://127.0.0.1:7071'
    ) {
      respond({ ok: false, error: 'Solicitud local no permitida.' })
      return
    }
    if (
      typeof message.text !== 'string' ||
      message.text.trim().length < 10 ||
      message.text.trim().length > 50000
    ) {
      respond({
        ok: false,
        error: 'Selecciona un texto de entre 10 y 50000 caracteres.',
      })
      return
    }
    if (pending) {
      respond({ ok: false, error: 'Ya hay una verificacion en curso.' })
      return
    }
    pending = true
    verifyClaim(message.text.trim())
      .then((result) => respond({ ok: true, result }))
      .catch(() =>
        respond({
          ok: false,
          error:
            'No se pudo completar la verificacion local. Revisa el backend.',
        })
      )
      .finally(() => {
        pending = false
      })
    return true
  })
}
