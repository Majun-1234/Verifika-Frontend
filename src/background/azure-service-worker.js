import { createDemoHandler } from './azureDemo.js'
import { createStorageHandler, safePreferences } from './azureStorage.js'
import { restrictAzureStorage } from '../lib/trustedStorage.js'
import { STORAGE_KEYS } from '../lib/storageKeys.js'
import {
  createCredentialStore,
  CREDENTIAL_MESSAGE,
  REMEMBERED_TOKEN_KEY,
} from './demoCredentials.js'
import { DEMO_TOKEN_KEY } from '../lib/demoSession.js'
import { AUTO_MESSAGE } from '../lib/autoScanPolicy.js'
import { createAutoScanWorker } from './autoScanWorker.js'

const credentials = createCredentialStore(chrome.runtime.id, chrome.storage)
const handle = createDemoHandler(
  chrome.runtime.id,
  chrome.storage.session,
  fetch,
  credentials.token
)
const storageHandle = createStorageHandler(chrome.runtime.id, chrome.storage)
const scan = createAutoScanWorker(
  chrome.runtime.id,
  chrome.storage,
  credentials.token,
  handle
)
// Sin endpoints externos ni operaciones genericas de acceso a claves.
void restrictAzureStorage().catch(() => {})
chrome.runtime.onMessage.addListener((message, sender, respond) => {
  restrictAzureStorage()
    .then(() =>
      message?.type === CREDENTIAL_MESSAGE
        ? credentials.handle(message, sender)
        : message?.type === AUTO_MESSAGE
          ? scan.handle(message, sender)
          : message?.type === 'VERIFIKA_AZURE_VERIFY'
            ? handle(message, sender)
            : storageHandle(message, sender)
    )
    .then(respond, () =>
      respond({ ok: false, error: 'Almacenamiento no disponible.' })
    )
  return true
})
chrome.storage.onChanged.addListener((changes, area) => {
  const credential =
    (area === 'session' && changes[DEMO_TOKEN_KEY]) ||
    (area === 'local' && changes[REMEMBERED_TOKEN_KEY])
  const preference =
    area === 'local' &&
    [STORAGE_KEYS.AUTO_DETECT, STORAGE_KEYS.SENSITIVITY].some((key) =>
      Object.hasOwn(changes, key)
    )
  if (!credential && !preference) return
  const resume =
    !!credential?.newValue ||
    (area === 'local' && changes[STORAGE_KEYS.AUTO_DETECT]?.newValue === true)
  const changed = scan.change(resume)
  void (async () => {
    await changed
    await restrictAzureStorage()
    const preferences = safePreferences(
      await chrome.storage.local.get([
        STORAGE_KEYS.AUTO_DETECT,
        STORAGE_KEYS.SENSITIVITY,
      ])
    )
    const tabs = await chrome.tabs.query({})
    await Promise.all(
      tabs
        .filter((tab) => Number.isInteger(tab.id))
        .map((tab) =>
          chrome.tabs
            .sendMessage(
              tab.id,
              { type: 'VERIFIKA_AZURE_PREFERENCES_CHANGED', preferences },
              { frameId: 0 }
            )
            .catch(() => {})
        )
    )
  })().catch(() => {})
})
