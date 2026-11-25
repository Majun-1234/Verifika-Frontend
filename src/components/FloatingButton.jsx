import { useCallback, useEffect, useRef, useState } from 'react'
import styles from './FloatingButton.module.css'

const STORAGE_KEY = 'verifika:floating-button-position'
const DRAG_THRESHOLD = 6 // px — por debajo de esto, se interpreta como clic, no arrastre
const MARGIN = 12 // separación mínima respecto al borde de la ventana

function loadStoredPosition() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (typeof parsed?.x === 'number' && typeof parsed?.y === 'number')
      return parsed
  } catch {
    // localStorage no disponible o corrupto — se ignora y se usa la posición por defecto
  }
  return null
}

function defaultPosition() {
  const size = 56
  return {
    x: window.innerWidth - size - 24,
    y: window.innerHeight - size - 24,
  }
}

function clamp(pos, size = 56) {
  return {
    x: Math.min(Math.max(pos.x, MARGIN), window.innerWidth - size - MARGIN),
    y: Math.min(Math.max(pos.y, MARGIN), window.innerHeight - size - MARGIN),
  }
}

/**
 * Botón flotante draggable — único punto de interacción del usuario en RRSS.
 *
 * status:
 *  - 'idle'     reposo, sin nada pendiente
 *  - 'scanning' analizando contenido en segundo plano (pulso sutil)
 *  - 'alert'    hay detecciones dudosas pendientes de revisión (badge con cantidad)
 *
 * onActivate(hasAlerts): se llama al hacer clic (no al soltar tras arrastrar).
 * En una extensión real, la posición se guardaría con chrome.storage en vez de
 * localStorage, para que persista entre pestañas y sitios.
 */
export default function FloatingButton({
  status = 'idle',
  alertCount = 0,
  onActivate,
  automatic = false,
}) {
  const [position, setPosition] = useState(
    () => loadStoredPosition() ?? defaultPosition()
  )
  const [dragging, setDragging] = useState(false)
  const dragState = useRef(null)
  const buttonRef = useRef(null)

  useEffect(() => {
    const onResize = () => setPosition((pos) => clamp(pos))
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  const persistPosition = useCallback((pos) => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(pos))
    } catch {
      // almacenamiento no disponible — la posición simplemente no persiste
    }
  }, [])

  const handlePointerDown = useCallback(
    (e) => {
      buttonRef.current?.setPointerCapture(e.pointerId)
      dragState.current = {
        startX: e.clientX,
        startY: e.clientY,
        originX: position.x,
        originY: position.y,
        moved: false,
      }
      setDragging(true)
    },
    [position]
  )

  const handlePointerMove = useCallback((e) => {
    if (!dragState.current) return
    const dx = e.clientX - dragState.current.startX
    const dy = e.clientY - dragState.current.startY

    if (Math.abs(dx) > DRAG_THRESHOLD || Math.abs(dy) > DRAG_THRESHOLD) {
      dragState.current.moved = true
    }

    if (dragState.current.moved) {
      setPosition(
        clamp({
          x: dragState.current.originX + dx,
          y: dragState.current.originY + dy,
        })
      )
    }
  }, [])

  const handlePointerUp = useCallback(
    (e) => {
      buttonRef.current?.releasePointerCapture(e.pointerId)
      const wasDrag = dragState.current?.moved
      setDragging(false)

      if (wasDrag) {
        persistPosition(position)
      } else {
        onActivate?.(alertCount > 0)
      }

      dragState.current = null
    },
    [position, persistPosition, onActivate, alertCount]
  )

  return (
    <button
      ref={buttonRef}
      type="button"
      className={styles.button}
      data-status={status}
      data-dragging={dragging}
      style={{ left: position.x, top: position.y }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          if (!event.repeat) onActivate?.(alertCount > 0)
        }
      }}
      aria-label={
        alertCount > 0
          ? `Verifika: ${alertCount} publicaciones dudosas detectadas`
          : automatic
            ? 'Verifika: escaneo automático sin alertas pendientes'
            : 'Verifika: verificar contenido'
      }
    >
      <span className={styles.ring} aria-hidden="true" />
      <span className={styles.icon} aria-hidden="true">
        <ShieldIcon />
      </span>
      {alertCount > 0 && (
        <span className={styles.badge} aria-hidden="true">
          {alertCount > 9 ? '9+' : alertCount}
        </span>
      )}
    </button>
  )
}

function ShieldIcon() {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none">
      <path
        d="M12 3l7 3v5.5c0 4.6-3 8.3-7 9.5-4-1.2-7-4.9-7-9.5V6l7-3z"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <path
        d="M9 12.3l2 2 4-4.3"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}
