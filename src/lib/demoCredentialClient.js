export async function credentialRequest(action, options = {}) {
  if (
    action === 'save' &&
    (typeof options.token !== 'string' ||
      !/^[A-Za-z0-9_-]{43}$/.test(options.token))
  ) {
    const error = new Error('Formato no válido.')
    error.code = 'INVALID_DEMO_TOKEN'
    throw error
  }
  const response = await chrome.runtime.sendMessage({
    type: 'VERIFIKA_AZURE_CREDENTIAL',
    action,
    ...options,
  })
  if (!response?.ok) {
    const error = new Error('Almacenamiento no disponible.')
    if (response?.code === 'INVALID_DEMO_TOKEN') error.code = response.code
    throw error
  }
  return response.mode
}
