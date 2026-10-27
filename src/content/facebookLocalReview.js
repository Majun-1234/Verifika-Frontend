import { createFacebookDiagnostic } from './detectionDiagnostic.js'

// Estado efímero por pestaña. Detectar/presentar nunca invoca al cliente.
export function createFacebookLocalReview(hostname, now) {
  const queue = []
  let pending = false
  let closed = false
  const scan = createFacebookDiagnostic(hostname, now, (candidate) => {
    if (
      !closed &&
      queue.length < 20 &&
      !queue.some((item) => item.hash === candidate.hash)
    ) {
      queue.push({ ...candidate, state: 'detected' })
    }
  })
  if (!scan) return null
  return {
    scan: (scope) => (closed ? Promise.resolve(null) : scan(scope)),
    count: () => queue.length,
    review() {
      if (closed || pending || !queue.length) return null
      queue[0].state = 'presented'
      return { ...queue[0] }
    },
    dismiss() {
      if (!pending) queue.shift()
    },
    async confirm(client, canStart = () => true) {
      const item = queue[0]
      if (closed || pending || item?.state !== 'presented' || !canStart())
        return false
      pending = true
      item.state = 'attempted' // No significa resultado correcto ni contenido verificado.
      try {
        await client(item.text)
        return true
      } finally {
        queue.shift() // Un único intento explícito; ningún reintento automático.
        pending = false
      }
    },
    close() {
      closed = true
      queue.length = 0
    },
  }
}
