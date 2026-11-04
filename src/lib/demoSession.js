import { restrictAzureStorage } from './trustedStorage.js'

export const DEMO_TOKEN_KEY = 'verifika:demo-session-token'

export async function demoSession(storage = chrome.storage.session) {
  if (storage === globalThis.chrome?.storage?.session)
    await restrictAzureStorage()
  await storage.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' })
  return storage
}

export async function saveDemoToken(token, storage) {
  if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token)) {
    const error = new Error('Formato de credencial no válido.')
    error.code = 'INVALID_DEMO_TOKEN'
    throw error
  }
  await (await demoSession(storage)).set({ [DEMO_TOKEN_KEY]: token })
}

export async function removeDemoToken(storage) {
  await (await demoSession(storage)).remove(DEMO_TOKEN_KEY)
}

export async function hasDemoToken(storage) {
  return Boolean(
    (await (await demoSession(storage)).get(DEMO_TOKEN_KEY))[DEMO_TOKEN_KEY]
  )
}
