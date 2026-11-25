import { useEffect, useRef, useState } from 'react'
import { credentialRequest } from '../lib/demoCredentialClient.js'

export default function DemoCredential() {
  const input = useRef(null)
  const [status, setStatus] = useState('Comprobando sesión…')
  const [busy, setBusy] = useState(false)
  const [remember, setRemember] = useState(false)
  const describe = (mode) =>
    mode === 'local'
      ? 'Credencial guardada en este computador.'
      : mode === 'session'
        ? 'Credencial guardada en esta sesión.'
        : 'Sin credencial.'
  useEffect(() => {
    credentialRequest('status').then(
      (mode) => {
        setStatus(describe(mode))
        setRemember(mode === 'local')
      },
      () => setStatus('Almacenamiento no disponible.')
    )
  }, [])
  const update = async (remove) => {
    if (busy) return
    setBusy(true)
    try {
      const mode = remove
        ? await credentialRequest('forget')
        : await credentialRequest('save', {
            token: input.current.value,
            remember,
          })
      setStatus(remove ? 'Credencial eliminada.' : describe(mode))
      setRemember(mode === 'local')
    } catch (error) {
      setStatus(
        error?.code === 'INVALID_DEMO_TOKEN'
          ? 'La credencial debe contener exactamente 43 caracteres: letras, números, guion o guion bajo, sin espacios ni el prefijo Bearer.'
          : 'No se pudo acceder al almacenamiento. La operación no fue confirmada.'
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
        Con una credencial disponible y la detección activada, se analizarán
        publicaciones visibles automáticamente. Guardar la credencial no
        confirma que el servidor la acepte. Sin recordar acceso, la credencial
        se elimina al cerrar el navegador o recargar la extensión. No recuerdes
        el acceso en computadores compartidos.
      </p>
      <p>
        Ante un error, el escaneo se suspende sin reintentos. Revisa acceso y
        cuota antes de desactivar y volver a activar la detección. Cancelar una
        solicitud no garantiza que el servidor no la haya consumido.
      </p>
      <label htmlFor="demo-credential">Credencial de acceso</label>
      <input
        id="demo-credential"
        ref={input}
        type="password"
        autoComplete="off"
        spellCheck={false}
      />
      <label>
        <input
          type="checkbox"
          checked={remember}
          disabled={busy}
          onChange={(event) => setRemember(event.target.checked)}
        />
        Recordar acceso en este computador
      </label>
      <button type="button" disabled={busy} onClick={() => update(false)}>
        Guardar acceso
      </button>
      <button type="button" disabled={busy} onClick={() => update(true)}>
        Olvidar acceso
      </button>
      <p role="status">{status}</p>
    </section>
  )
}
