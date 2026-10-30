import { useEffect, useRef, useState } from 'react'
import {
  hasDemoToken,
  saveDemoToken,
  removeDemoToken,
} from '../lib/demoSession.js'

export default function DemoCredential() {
  const input = useRef(null)
  const [status, setStatus] = useState('Comprobando sesión…')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    hasDemoToken().then(
      (present) =>
        setStatus(
          present ? 'Credencial guardada en esta sesión.' : 'Sin credencial.'
        ),
      () => setStatus('Almacenamiento de sesión no disponible.')
    )
  }, [])
  const update = async (remove) => {
    if (busy) return
    setBusy(true)
    try {
      if (remove) await removeDemoToken()
      else await saveDemoToken(input.current.value)
      setStatus(
        remove ? 'Credencial eliminada.' : 'Credencial guardada en esta sesión.'
      )
    } catch (error) {
      setStatus(
        error?.code === 'INVALID_DEMO_TOKEN'
          ? 'La credencial debe contener exactamente 43 caracteres: letras, números, guion o guion bajo, sin espacios ni el prefijo Bearer.'
          : 'No se pudo acceder al almacenamiento de sesión. La operación no fue confirmada.'
      )
    } finally {
      input.current.value = ''
      setBusy(false)
    }
  }
  return (
    <section aria-label="Acceso a la demostración" style={{ padding: 16 }}>
      <h2>Demostración Azure</h2>
      <p>
        Solo verificación manual. La credencial se elimina al cerrar el
        navegador o recargar la extensión.
      </p>
      <label htmlFor="demo-credential">Credencial temporal</label>
      <input
        id="demo-credential"
        ref={input}
        type="password"
        autoComplete="off"
        spellCheck={false}
      />
      <button type="button" disabled={busy} onClick={() => update(false)}>
        Guardar en sesión
      </button>
      <button type="button" disabled={busy} onClick={() => update(true)}>
        Eliminar credencial
      </button>
      <p role="status">{status}</p>
    </section>
  )
}
