// Limits shared by the content controller and the trusted Azure worker.
export const AUTO_SCAN = Object.freeze({
  visibleMs: 2000,
  pollMs: 250,
  pendingLimit: 2,
  attemptLimit: 500,
  minLength: 10,
  maxLength: 50000,
})
export const AUTO_MESSAGE = 'VERIFIKA_AZURE_SCAN'
export const AUTO_STATE_KEY = 'verifika:auto-scan-session'
export const normalizePost = (text) => text.replace(/\s+/gu, ' ').trim()
