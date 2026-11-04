import { DEMO_TOKEN_KEY, demoSession } from '../lib/demoSession.js'

export const DEMO_ENDPOINT =
  'https://verifika-api-fqcwaneub4cpgybe.mexicocentral-01.azurewebsites.net/api/verify'
const sites = [
  'facebook.com',
  'instagram.com',
  'x.com',
  'twitter.com',
  'tiktok.com',
]

export function allowedSender(sender, id) {
  try {
    const url = new URL(sender.url)
    return (
      sender.id === id &&
      Number.isInteger(sender.tab?.id) &&
      sender.frameId === 0 &&
      url.protocol === 'https:' &&
      sites.some(
        (site) => url.hostname === site || url.hostname.endsWith('.' + site)
      )
    )
  } catch {
    return false
  }
}

export function createDemoHandler(
  runtimeId,
  storage,
  fetchImpl = fetch,
  readToken
) {
  let pending = false
  return async (message, sender) => {
    const fail = (error) => ({ ok: false, error })
    if (
      !allowedSender(sender, runtimeId) ||
      message?.type !== 'VERIFIKA_AZURE_VERIFY' ||
      Object.keys(message).some((key) => !['type', 'text'].includes(key))
    )
      return fail('Solicitud no permitida.')
    if (
      typeof message.text !== 'string' ||
      message.text.trim().length < 10 ||
      message.text.trim().length > 50000
    )
      return fail('Selecciona un texto de entre 10 y 50000 caracteres.')
    if (pending) return fail('Ya hay una verificación en curso.')
    pending = true
    try {
      const token = readToken
        ? await readToken()
        : (await (await demoSession(storage)).get(DEMO_TOKEN_KEY))[
            DEMO_TOKEN_KEY
          ]
      if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token))
        return fail(
          'Introduce la credencial de demostración en el popup de Verifika.'
        )
      const response = await fetchImpl(DEMO_ENDPOINT, {
        method: 'POST',
        redirect: 'error',
        credentials: 'omit',
        cache: 'no-store',
        signal: AbortSignal.timeout(25000),
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer ' + token,
        },
        body: JSON.stringify({ text: message.text.trim() }),
      })
      if (!response.ok) {
        await response.body?.cancel()
        return fail(
          {
            401: 'Credencial no válida. Revisa la credencial en el popup.',
            429: 'Cuota agotada o verificación en curso. Consulta al responsable de la demo.',
            503: 'La demostración está cerrada o temporalmente no disponible.',
          }[response.status] || 'No se pudo completar la verificación.'
        )
      }
      const result = await response.json()
      return {
        ok: true,
        result: {
          ...result,
          analyzedAt: new Date().toLocaleTimeString('es-CL', {
            hour: '2-digit',
            minute: '2-digit',
          }),
        },
      }
    } catch {
      return fail(
        'No se confirmó la respuesta. No se reintentó automáticamente; consulta al responsable antes de repetir.'
      )
    } finally {
      pending = false
    }
  }
}
