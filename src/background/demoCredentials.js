import { DEMO_TOKEN_KEY } from '../lib/demoSession.js'
import { restrictAzureStorage } from '../lib/trustedStorage.js'

export const REMEMBERED_TOKEN_KEY = 'verifika:demo-remembered-token'
export const CREDENTIAL_MESSAGE = 'VERIFIKA_AZURE_CREDENTIAL'
const valid = (token) =>
  typeof token === 'string' && /^[A-Za-z0-9_-]{43}$/.test(token)

// One queue for reads and mutations; no credential is returned over messaging.
export function createCredentialStore(id, storage) {
  let queue = Promise.resolve()
  let uncertain = false
  const serial = (operation) => {
    const result = queue.then(async () => {
      await restrictAzureStorage(storage)
      return operation()
    })
    queue = result.catch(() => {})
    return result
  }
  const read = async () => {
    const temporary = (await storage.session.get(DEMO_TOKEN_KEY))[
      DEMO_TOKEN_KEY
    ]
    const remembered = (await storage.local.get(REMEMBERED_TOKEN_KEY))[
      REMEMBERED_TOKEN_KEY
    ]
    if (temporary !== undefined && remembered !== undefined)
      throw new Error('AMBIGUOUS_STORAGE')
    const token = temporary ?? remembered
    if (token !== undefined && !valid(token)) throw new Error('INVALID_STORAGE')
    return {
      token,
      mode:
        token === undefined
          ? 'none'
          : temporary !== undefined
            ? 'session'
            : 'local',
    }
  }
  const clear = async () => {
    const results = await Promise.allSettled([
      storage.session.remove(DEMO_TOKEN_KEY),
      storage.local.remove(REMEMBERED_TOKEN_KEY),
    ])
    if (results.some((result) => result.status === 'rejected'))
      throw new Error('STORAGE_FAILED')
    if ((await read()).mode !== 'none') throw new Error('STORAGE_FAILED')
  }
  return {
    token: () =>
      serial(async () => {
        if (uncertain) throw new Error('STORAGE_UNCONFIRMED')
        return (await read()).token
      }),
    async handle(message, sender) {
      if (
        sender?.id !== id ||
        sender.tab ||
        sender.url !== `chrome-extension://${id}/popup.html` ||
        message?.type !== CREDENTIAL_MESSAGE ||
        !['status', 'save', 'forget'].includes(message.action) ||
        Object.keys(message).some(
          (key) =>
            !(
              message.action === 'save'
                ? ['type', 'action', 'token', 'remember']
                : ['type', 'action']
            ).includes(key)
        )
      )
        return { ok: false, error: 'Solicitud no permitida.' }
      if (
        message.action === 'save' &&
        (!valid(message.token) || typeof message.remember !== 'boolean')
      )
        return {
          ok: false,
          code: 'INVALID_DEMO_TOKEN',
          error: 'Formato de credencial no válido.',
        }
      try {
        return await serial(async () => {
          if (message.action === 'status' && uncertain)
            throw new Error('STORAGE_UNCONFIRMED')
          if (message.action === 'forget') await clear()
          if (message.action === 'save') {
            // Remove both copies before writing. Failure never falls back to an old token.
            await clear()
            const area = message.remember ? storage.local : storage.session
            const key = message.remember ? REMEMBERED_TOKEN_KEY : DEMO_TOKEN_KEY
            await area.set({ [key]: message.token })
          }
          const mode = (await read()).mode
          uncertain = false
          return { ok: true, mode }
        })
      } catch {
        if (message.action !== 'status') uncertain = true
        return {
          ok: false,
          error:
            'Almacenamiento no disponible. La operación no fue confirmada.',
        }
      }
    },
  }
}
