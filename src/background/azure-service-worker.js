import { createDemoHandler } from './azureDemo.js'

const handle = createDemoHandler(chrome.runtime.id, chrome.storage.session)
// No onMessageExternal, no mensajes desde window y ningún destino configurable.
chrome.runtime.onMessage.addListener((message, sender, respond) => {
  handle(message, sender).then(respond, () =>
    respond({ ok: false, error: 'Demostración no disponible.' })
  )
  return true
})
