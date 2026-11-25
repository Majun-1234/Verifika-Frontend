import { useEffect, useRef, useState, useCallback } from 'react'
import FloatingButton from '../components/FloatingButton'
import ResultPanel from '../components/ResultPanel'
import { looksSuspicious } from '../lib/keywordFilter'
import { verifyClaim } from '../lib/apiClient'
import { findNewPosts, findFocusedPost } from './feedScanner'
import { storageGet, appendHistory, onStorageChange } from '../lib/storage'
import { STORAGE_KEYS, DEFAULT_SETTINGS } from '../lib/storageKeys'
import styles from './ContentApp.module.css'
import FacebookLocalReview from './FacebookLocalReview.jsx'
import ScanStatus from './ScanStatus.jsx'
import { startAzureScan } from './azureAutoScan.js'

const AZURE_DEMO = import.meta.env.VITE_AZURE_DEMO === 'true'
const LOCAL_TEST = import.meta.env.VITE_LOCAL_EXTENSION === 'true' || AZURE_DEMO
const FACEBOOK =
  location.hostname === 'facebook.com' ||
  location.hostname.endsWith('.facebook.com')
const SCAN_INTERVAL_MS = 2500

function makeHistoryEntry(text, result) {
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    verdict: result.verdict,
    snippet: text.slice(0, 90),
    date: new Date().toLocaleDateString('es-CL', {
      day: '2-digit',
      month: 'short',
    }),
    resultData: result,
    thumbnailText: text.trim()[0]?.toUpperCase() ?? '?',
  }
}

export default function ContentApp() {
  const [autoDetect, setAutoDetect] = useState(DEFAULT_SETTINGS.autoDetect)
  const [sensitivity, setSensitivity] = useState(DEFAULT_SETTINGS.sensitivity)
  const [queue, setQueue] = useState([]) // detecciones automáticas pendientes de revisar: {text, result}
  const [buttonStatus, setButtonStatus] = useState('idle')
  // Panel activo: { sourceText, result, fromQueue } | null
  const [activePanel, setActivePanel] = useState(null)

  const selectedText = useRef('')
  const manualPending = useRef(false)
  const scanner = useRef(null)
  const [resumingScan, setResumingScan] = useState(false)
  const [localError, setLocalError] = useState('')
  const [scanMessage, setScanMessage] = useState(
    'Comprobando disponibilidad del escaneo…'
  )
  const seenElements = useRef(new WeakMap())
  const isScanningRef = useRef(false) // evita solapar ciclos de escaneo si uno tarda más que el intervalo

  // Cargar configuración y mantenerla sincronizada si cambia desde el popup
  useEffect(() => {
    let cancelled = false
    ;(async () => {
      const stored = await storageGet(
        STORAGE_KEYS.AUTO_DETECT,
        DEFAULT_SETTINGS.autoDetect
      )
      const storedSensitivity = await storageGet(
        STORAGE_KEYS.SENSITIVITY,
        DEFAULT_SETTINGS.sensitivity
      )
      if (!cancelled) {
        setAutoDetect(stored)
        setSensitivity(storedSensitivity)
      }
    })().catch((error) => {
      if (!AZURE_DEMO) throw error
      if (!cancelled && AZURE_DEMO)
        setLocalError('No se pudieron cargar las preferencias.')
    })
    const offAuto = onStorageChange(STORAGE_KEYS.AUTO_DETECT, (v) =>
      setAutoDetect(v ?? DEFAULT_SETTINGS.autoDetect)
    )
    const offSens = onStorageChange(STORAGE_KEYS.SENSITIVITY, (v) =>
      setSensitivity(v ?? DEFAULT_SETTINGS.sensitivity)
    )
    return () => {
      cancelled = true
      offAuto()
      offSens()
    }
  }, [])

  const appendToHistory = useCallback(async (entry) => {
    try {
      await appendHistory(entry)
    } catch (error) {
      if (!AZURE_DEMO) throw error
      if (AZURE_DEMO)
        setLocalError('El resultado no se pudo guardar en el historial.')
    }
  }, [])

  useEffect(() => {
    if (!AZURE_DEMO) return
    const stop = startAzureScan({
      onResult(text, result) {
        void appendToHistory(makeHistoryEntry(text, result))
        setQueue((previous) => [...previous, { text, result }].slice(-100))
        setButtonStatus('alert')
      },
      onState(message, scanning) {
        setScanMessage(message)
        setButtonStatus((previous) =>
          previous === 'alert' ? previous : scanning ? 'scanning' : 'idle'
        )
      },
      onClear() {
        setQueue([])
        setActivePanel(null)
        setButtonStatus('idle')
      },
    })
    scanner.current = stop
    return () => {
      scanner.current = null
      stop?.()
    }
  }, [appendToHistory])

  // Escaneo periódico del feed (Capa 1: filtro local antes de llamar al backend)
  useEffect(() => {
    if (LOCAL_TEST || FACEBOOK) return // Facebook sólo verifica tras una acción manual.
    if (!autoDetect) {
      // oxlint-disable-next-line react/set-state-in-effect -- Conserva el reset visual existente al desactivar el escaneo; no cancela verificaciones en curso.
      setButtonStatus((s) => (s === 'scanning' ? 'idle' : s))
      return
    }

    const interval = setInterval(async () => {
      if (isScanningRef.current) return // ya hay un ciclo en curso, no solapar

      const fresh = findNewPosts(seenElements.current)
      if (fresh.length === 0) return

      const suspicious = fresh.filter((post) =>
        looksSuspicious(post.text, sensitivity)
      )
      if (suspicious.length === 0) return

      isScanningRef.current = true
      setButtonStatus((s) => (s === 'alert' ? s : 'scanning'))

      // Secuencial a propósito: evita mandar varias solicitudes en paralelo
      // al backend por cada ciclo de escaneo (cuida la cuota gratuita de las APIs).
      for (const post of suspicious) {
        try {
          const result = await verifyClaim(post.text)
          appendToHistory(makeHistoryEntry(post.text, result))
          setQueue((prev) => [...prev, { text: post.text, result }])
          setButtonStatus('alert')
        } catch (err) {
          console.error(
            '[Verifika] Error al verificar publicación detectada:',
            err
          )
        }
      }

      isScanningRef.current = false
      setButtonStatus((s) => (s === 'alert' ? s : 'idle'))
    }, SCAN_INTERVAL_MS)

    return () => clearInterval(interval)
  }, [autoDetect, sensitivity, appendToHistory])

  const handleActivate = useCallback(
    async (hasAlerts, reviewedText) => {
      if (hasAlerts && queue.length > 0) {
        const [first] = queue
        setActivePanel({
          sourceText: first.text,
          result: first.result,
          fromQueue: true,
        })
        return
      }

      // Sin detecciones pendientes: verificación manual forzada por el usuario
      const focused =
        LOCAL_TEST || FACEBOOK
          ? { text: reviewedText ?? selectedText.current }
          : findFocusedPost()
      if (LOCAL_TEST || FACEBOOK) {
        if (manualPending.current) return
        if (!focused.text) {
          setLocalError('Selecciona un texto antes de verificar.')
          return
        }
        if (focused.text.length < 10) {
          setLocalError('Selecciona al menos 10 caracteres para verificar.')
          return
        }
        manualPending.current = true
        setLocalError('')
      }
      if (!focused) return

      setButtonStatus('scanning')
      try {
        let result
        if (LOCAL_TEST) {
          const reply = await chrome.runtime.sendMessage({
            type: AZURE_DEMO
              ? 'VERIFIKA_AZURE_VERIFY'
              : 'VERIFIKA_LOCAL_VERIFY',
            text: focused.text,
          })
          if (!reply?.ok)
            throw new Error(
              reply?.error || 'No se pudo contactar con el backend.'
            )
          result = reply.result
        } else {
          result = await verifyClaim(focused.text)
        }
        appendToHistory(makeHistoryEntry(focused.text, result))
        setActivePanel({ sourceText: focused.text, result, fromQueue: false })
      } catch (err) {
        if (LOCAL_TEST || FACEBOOK) setLocalError(err.message)
        else console.error('[Verifika] Error en verificación manual:', err)
      } finally {
        manualPending.current = false
        setButtonStatus((s) => (s === 'alert' ? s : 'idle'))
      }
    },
    [queue, appendToHistory]
  )

  // Pasa a la siguiente detección de la cola sin cerrar el panel.
  const handleNext = useCallback(() => {
    setQueue((prev) => {
      const rest = prev.slice(1)
      if (rest.length > 0) {
        setActivePanel({
          sourceText: rest[0].text,
          result: rest[0].result,
          fromQueue: true,
        })
      } else {
        setActivePanel(null)
        setButtonStatus('idle')
      }
      return rest
    })
  }, [])

  // Cerrar marca la detección actual como revisada (sale de la cola).
  const handleClose = useCallback(() => {
    if (activePanel?.fromQueue) {
      setQueue((prev) => {
        const rest = prev.slice(1)
        setButtonStatus(rest.length > 0 ? 'alert' : 'idle')
        return rest
      })
    }
    setActivePanel(null)
  }, [activePanel])

  return (
    <div
      className={styles.root}
      onClickCapture={
        AZURE_DEMO
          ? (event) => {
              if (!event.isTrusted) event.stopPropagation()
            }
          : undefined
      }
      onPointerUpCapture={
        AZURE_DEMO
          ? (event) => {
              if (!event.isTrusted) event.stopPropagation()
            }
          : undefined
      }
      onKeyDownCapture={
        AZURE_DEMO
          ? (event) => {
              if (!event.isTrusted) event.stopPropagation()
            }
          : undefined
      }
      onPointerDownCapture={
        !AZURE_DEMO && (LOCAL_TEST || FACEBOOK)
          ? () => {
              selectedText.current =
                window.getSelection()?.toString().trim() || ''
            }
          : undefined
      }
    >
      {AZURE_DEMO && (
        <ScanStatus
          diagnostics={import.meta.env.VITE_SCAN_DIAGNOSTICS === 'true'}
          message={scanMessage}
          error={localError}
          pending={resumingScan}
          onResume={async () => {
            const current = scanner.current
            if (!current?.resume) return
            setResumingScan(true)
            try {
              await current.resume()
            } finally {
              if (scanner.current === current) setResumingScan(false)
            }
          }}
        />
      )}
      {!AZURE_DEMO && (LOCAL_TEST || FACEBOOK) && (
        <div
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
          <span>
            {AZURE_DEMO
              ? 'Demostración Azure: solo selección manual; escaneo desactivado.'
              : FACEBOOK
                ? 'Facebook: detección de candidatos; verificación solo manual.'
                : 'Prueba local: solo texto seleccionado; escaneo desactivado.'}
          </span>
          <button
            type="button"
            disabled={buttonStatus === 'scanning'}
            onPointerDown={(event) => event.preventDefault()}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                selectedText.current =
                  window.getSelection()?.toString().trim() || ''
              }
            }}
            onClick={() => handleActivate(false)}
            style={{ display: 'block', marginTop: 8, padding: '8px 12px' }}
          >
            {buttonStatus === 'scanning'
              ? 'Verificando…'
              : 'Verificar selección'}
          </button>
          {localError && <p role="alert">{localError}</p>}
          {!AZURE_DEMO && (
            <FacebookLocalReview
              busy={buttonStatus === 'scanning'}
              canVerify={() => !manualPending.current}
              onVerify={(text) => handleActivate(false, text)}
            />
          )}
        </div>
      )}
      <FloatingButton
        status={buttonStatus}
        alertCount={queue.length}
        onActivate={
          AZURE_DEMO
            ? (hasAlerts) => {
                if (hasAlerts) void handleActivate(true)
              }
            : handleActivate
        }
        automatic={AZURE_DEMO}
      />

      {activePanel && (
        <div className={styles.overlay} onClick={handleClose}>
          <div onClick={(e) => e.stopPropagation()}>
            <ResultPanel
              {...activePanel.result}
              sourceText={activePanel.sourceText}
              remainingCount={activePanel.fromQueue ? queue.length - 1 : 0}
              onNext={handleNext}
              onClose={handleClose}
            />
          </div>
        </div>
      )}
    </div>
  )
}
