import { useEffect, useRef, useState } from 'react'
import { createFacebookLocalReview } from './facebookLocalReview.js'

export default function FacebookLocalReview({ onVerify, canVerify, busy }) {
  const controller = useRef(null)
  const [count, setCount] = useState(0)
  const [review, setReview] = useState(null)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    const model = createFacebookLocalReview(location.hostname)
    if (!model) return
    controller.current = model
    let alive = true
    const tick = async () => {
      try {
        await model.scan()
        if (alive) setCount(model.count())
      } catch {
        if (alive) setError('No se pudieron revisar los candidatos locales.')
      }
    }
    const timer = setInterval(tick, 2500)
    void tick()
    return () => {
      alive = false
      clearInterval(timer)
      model.close()
      controller.current = null
    }
  }, [])

  if (!count && !error) return null
  return (
    <section
      style={{ marginTop: 8, borderTop: '1px solid #ddd', paddingTop: 8 }}
    >
      {!review && count > 0 && (
        <button
          disabled={busy || sending}
          onClick={() => setReview(controller.current.review())}
        >
          Revisar texto detectado en Facebook ({count})
        </button>
      )}
      {review && (
        <>
          <p>
            Texto visible; puede estar incompleto. Revisa o amplía la
            publicación antes de verificar
          </p>
          <p
            style={{
              maxHeight: '25vh',
              overflowY: 'auto',
              whiteSpace: 'pre-wrap',
              overflowWrap: 'anywhere',
            }}
          >
            {review.text}
          </p>
          <small>
            Es una captura del momento de detección. Si amplías la publicación,
            descarta esta captura y selecciona el texto actualizado.
          </small>
          <div>
            <button
              disabled={busy || sending}
              onClick={async () => {
                setSending(true)
                try {
                  const started = await controller.current.confirm(
                    onVerify,
                    canVerify
                  )
                  if (started) setReview(null)
                } catch {
                  setError(
                    'No se pudo completar el intento. No se reintentará automáticamente.'
                  )
                  setReview(null)
                } finally {
                  setSending(false)
                  setCount(controller.current?.count() ?? 0)
                }
              }}
            >
              {sending ? 'Verificando…' : 'Verificar este texto'}
            </button>
            <button
              disabled={busy || sending}
              onClick={() => {
                controller.current.dismiss()
                setReview(null)
                setCount(controller.current.count())
              }}
            >
              Descartar
            </button>
          </div>
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  )
}
