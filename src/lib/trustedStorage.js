// La restriccion afecta al area completa, no a una clave individual.
export async function restrictAzureStorage(storage = chrome.storage) {
  await Promise.all([
    storage.local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' }),
    storage.session.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' }),
  ])
}
