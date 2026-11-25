export default function ScanStatus({
  diagnostics = false,
  message = '',
  error = '',
  pending = false,
  onResume,
}) {
  const needsRecovery =
    /^(Escaneo suspendido|Sin credencial|Worker no disponible|No se pudo|Solicitud anterior|Almacenamiento|Límite local|Reactivación no confirmada|No se puede reactivar|Hay una solicitud|Escaneo no disponible)/i.test(
      message
    )
  if (!diagnostics && !needsRecovery && !error) return null
  return (
    <section
      aria-label="Estado del escaneo"
      style={{
        position: 'fixed',
        zIndex: 2147483000,
        bottom: 90,
        right: 24,
        background: 'white',
        color: '#222',
        padding: 12,
        maxWidth: 320,
      }}
    >
      {(diagnostics || needsRecovery) && (
        <p role="status">
          {diagnostics ? message : message.split(' Candidatos:')[0]}
        </p>
      )}
      {(diagnostics || needsRecovery) && (
        <button type="button" disabled={pending} onClick={onResume}>
          {pending ? 'Reactivando escaneo…' : 'Reactivar escaneo'}
        </button>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  )
}
