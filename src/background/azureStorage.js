import { allowedSender } from './azureDemo.js'
import { STORAGE_KEYS, DEFAULT_SETTINGS } from '../lib/storageKeys.js'
import { restrictAzureStorage } from '../lib/trustedStorage.js'

export function safePreferences(values) {
  return {
    [STORAGE_KEYS.AUTO_DETECT]:
      typeof values[STORAGE_KEYS.AUTO_DETECT] === 'boolean'
        ? values[STORAGE_KEYS.AUTO_DETECT]
        : DEFAULT_SETTINGS.autoDetect,
    [STORAGE_KEYS.SENSITIVITY]: ['low', 'medium', 'high'].includes(
      values[STORAGE_KEYS.SENSITIVITY]
    )
      ? values[STORAGE_KEYS.SENSITIVITY]
      : DEFAULT_SETTINGS.sensitivity,
  }
}
function validEntry(entry) {
  return (
    entry &&
    !Array.isArray(entry) &&
    Object.keys(entry).every((key) =>
      [
        'id',
        'verdict',
        'snippet',
        'date',
        'resultData',
        'thumbnailText',
      ].includes(key)
    ) &&
    ['id', 'verdict', 'snippet', 'date', 'thumbnailText'].every(
      (key) => typeof entry[key] === 'string'
    ) &&
    entry.resultData &&
    typeof entry.resultData === 'object' &&
    !Array.isArray(entry.resultData) &&
    Object.keys(entry.resultData).every((key) =>
      [
        'verdict',
        'confidence',
        'explanation',
        'evidence',
        'sources',
        'analyzedAt',
      ].includes(key)
    ) &&
    JSON.stringify(entry).length <= 256000
  )
}
export function createStorageHandler(runtimeId, storage) {
  let pending = Promise.resolve()
  return async (message, sender) => {
    const fail = () => ({ ok: false, error: 'Almacenamiento no disponible.' })
    if (!allowedSender(sender, runtimeId)) return fail()
    const preferences =
      message?.type === 'VERIFIKA_AZURE_PREFERENCES' &&
      Object.keys(message).length === 1
    const append =
      message?.type === 'VERIFIKA_AZURE_HISTORY_APPEND' &&
      Object.keys(message).length === 2 &&
      validEntry(message.entry)
    if (!preferences && !append) return fail()
    try {
      await restrictAzureStorage(storage)
      if (preferences) {
        const values = await storage.local.get([
          STORAGE_KEYS.AUTO_DETECT,
          STORAGE_KEYS.SENSITIVITY,
        ])
        return { ok: true, preferences: safePreferences(values) }
      }
      // Serializa los append del worker para no perder resultados entre pestanas.
      const operation = pending.then(async () => {
        const values = await storage.local.get(STORAGE_KEYS.HISTORY)
        const history = Array.isArray(values[STORAGE_KEYS.HISTORY])
          ? values[STORAGE_KEYS.HISTORY]
          : []
        await storage.local.set({
          [STORAGE_KEYS.HISTORY]: [message.entry, ...history].slice(0, 100),
        })
      })
      pending = operation.catch(() => {})
      await operation
      return { ok: true }
    } catch {
      return fail()
    }
  }
}
