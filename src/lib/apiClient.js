const API_BASE_URL = import.meta.env.VITE_API_BASE_URL

/**
 * Llama al backend real (Azure Function) para verificar una afirmación.
 * Lanza un error si la solicitud falla — quien la use debe manejarlo.
 */
export async function verifyClaim(text) {
  if (!API_BASE_URL) {
    throw new Error(
      'Falta configurar VITE_API_BASE_URL (revisa tu archivo .env)'
    )
  }

  const response = await fetch(`${API_BASE_URL}/api/verify`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text }),
  })

  if (!response.ok) {
    const errorBody = await response.json().catch(() => null)
    throw new Error(
      errorBody?.error ?? `El servidor respondió ${response.status}`
    )
  }

  const result = await response.json()
  return {
    ...result,
    analyzedAt: new Date().toLocaleTimeString('es-CL', {
      hour: '2-digit',
      minute: '2-digit',
    }),
  }
}
