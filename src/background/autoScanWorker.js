import { allowedSender } from './azureDemo.js'
import { safePreferences } from './azureStorage.js'
import { STORAGE_KEYS } from '../lib/storageKeys.js'
import {
  AUTO_MESSAGE,
  AUTO_SCAN,
  AUTO_STATE_KEY,
  normalizePost,
} from '../lib/autoScanPolicy.js'

// Trusted worker only. Persist hashes, never publication text or credentials.
export function createAutoScanWorker(id, storage, readToken, verify) {
  let state,
    active = null,
    revision = 0,
    storageFailed = false
  const instance = crypto.randomUUID()
  let writes = Promise.resolve()
  const ready = (async () => {
    try {
      const saved = (await storage.session.get(AUTO_STATE_KEY))[AUTO_STATE_KEY]
      if (
        saved !== undefined &&
        (!saved ||
          !Array.isArray(saved.attempts) ||
          saved.attempts.length > AUTO_SCAN.attemptLimit ||
          saved.attempts.some((hash) => !/^[a-f0-9]{64}$/.test(hash)) ||
          typeof saved.suspended !== 'string' ||
          typeof saved.inFlight !== 'boolean')
      )
        throw new Error('storage')
      state = saved || { attempts: [], suspended: '', inFlight: false }
      if (state.inFlight)
        state.suspended =
          'Solicitud anterior sin resultado confirmado. Escaneo suspendido.'
    } catch {
      storageFailed = true
      state = {
        attempts: [],
        inFlight: false,
        suspended: 'Almacenamiento del escaneo no disponible.',
      }
    }
  })()
  function persist() {
    const copy = { ...state, attempts: [...state.attempts] }
    writes = writes
      .then(() => storage.session.set({ [AUTO_STATE_KEY]: copy }))
      .catch(() => {
        storageFailed = true
        state.suspended = 'Almacenamiento del escaneo no disponible.'
      })
    return writes
  }
  async function status() {
    await ready
    const preferences = safePreferences(
      await storage.local.get([
        STORAGE_KEYS.AUTO_DETECT,
        STORAGE_KEYS.SENSITIVITY,
      ])
    )
    const token = await readToken()
    return {
      ok: true,
      available: typeof token === 'string' && /^[A-Za-z0-9_-]{43}$/.test(token),
      enabled: preferences[STORAGE_KEYS.AUTO_DETECT],
      sensitivity: preferences[STORAGE_KEYS.SENSITIVITY],
      suspended: state.suspended,
      busy: !!active || verify.isPending(),
      revision: instance + ':' + revision,
    }
  }
  async function change(resume = false) {
    revision++
    const operation = active
    operation?.controller.abort()
    await ready
    if (operation)
      state.suspended =
        'Solicitud cancelada; el consumo no puede descartarse. Escaneo suspendido.'
    else if (resume && !storageFailed) {
      state.suspended = ''
      state.inFlight = false
    }
    await persist()
  }
  async function handle(message, sender) {
    if (
      !allowedSender(sender, id) ||
      message?.type !== AUTO_MESSAGE ||
      !['status', 'verify', 'cancel', 'resume'].includes(message.action) ||
      Object.keys(message).some(
        (key) =>
          !(
            message.action === 'verify'
              ? ['type', 'action', 'text', 'revision']
              : ['type', 'action']
          ).includes(key)
      )
    )
      return { ok: false, error: 'Solicitud no permitida.' }
    try {
      if (message.action === 'status') return await status()
      if (message.action === 'resume') {
        const current = await status()
        if (active || verify.isPending())
          return {
            ok: false,
            error: 'Hay una solicitud pendiente. Espera antes de reactivar.',
          }
        if (!current.available || !current.enabled || storageFailed)
          return {
            ok: false,
            error:
              'No se puede reactivar: comprueba credencial, preferencia y almacenamiento.',
          }
        await change(true)
        const resumed = await status()
        return resumed.suspended
          ? { ok: false, error: resumed.suspended }
          : resumed
      }
      if (message.action === 'cancel') {
        // Invalidate a request still waiting to enter this handler as well.
        if (!active || active.tab === sender.tab.id) await change()
        return { ok: true }
      }
      if (active || verify.isPending()) return { ok: false, code: 'busy' }
      if (typeof message.text !== 'string')
        return { ok: false, code: 'invalid' }
      const text = normalizePost(message.text)
      if (
        text.length < AUTO_SCAN.minLength ||
        text.length > AUTO_SCAN.maxLength
      )
        return { ok: false, code: 'invalid' }
      const operation = {
        tab: sender.tab.id,
        controller: new AbortController(),
        revision,
      }
      active = operation
      try {
        const current = await status()
        if (
          !current.available ||
          !current.enabled ||
          current.suspended ||
          storageFailed ||
          message.revision !== current.revision ||
          operation.controller.signal.aborted
        )
          return { ok: false, code: 'stopped' }
        const hash = Array.from(
          new Uint8Array(
            await crypto.subtle.digest(
              'SHA-256',
              new TextEncoder().encode(text)
            )
          ),
          (byte) => byte.toString(16).padStart(2, '0')
        ).join('')
        if (state.attempts.includes(hash))
          return { ok: false, code: 'duplicate' }
        if (state.attempts.length >= AUTO_SCAN.attemptLimit) {
          state.suspended =
            'Límite local de intentos alcanzado. Escaneo suspendido.'
          await persist()
          return { ok: false, code: 'stopped', error: state.suspended }
        }
        state.attempts.push(hash)
        state.inFlight = true
        await persist()
        const reply = await verify(
          { type: 'VERIFIKA_AZURE_VERIFY', text },
          sender,
          {
            signal: operation.controller.signal,
            beforeSend: async (token) => {
              const latest = await status()
              const unchangedCredential = (await readToken()) === token
              if (
                !unchangedCredential ||
                storageFailed ||
                !latest.available ||
                !latest.enabled ||
                latest.suspended ||
                operation.revision !== revision ||
                operation.controller.signal.aborted
              )
                throw new Error('stopped')
            },
          }
        )
        state.inFlight = false
        if (
          !reply.ok ||
          operation.revision !== revision ||
          operation.controller.signal.aborted
        ) {
          state.suspended =
            'Escaneo suspendido: ' +
            (reply.error || 'Solicitud cancelada; consumo no confirmado.')
          await persist()
          return { ok: false, code: 'suspended', error: state.suspended }
        }
        await persist()
        if (storageFailed)
          return { ok: false, code: 'suspended', error: state.suspended }
        return reply
      } finally {
        if (active === operation) active = null
      }
    } catch {
      revision++
      active?.controller.abort()
      await ready
      state.suspended =
        'No se pudo confirmar el estado del escaneo. Escaneo suspendido.'
      await persist()
      return { ok: false, code: 'suspended', error: state.suspended }
    }
  }
  return { handle, change }
}
