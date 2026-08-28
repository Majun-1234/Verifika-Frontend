import { useEffect, useRef, useState, useCallback } from 'react'
import FloatingButton from '../components/FloatingButton'
import ResultPanel from '../components/ResultPanel'
import { looksSuspicious } from '../lib/keywordFilter'
import { simulateVerification } from '../lib/mockVerify'
import { findNewPosts, findFocusedPost } from './feedScanner'
import { storageGet, storageSet, onStorageChange } from '../lib/storage'
import { STORAGE_KEYS, DEFAULT_SETTINGS } from '../lib/storageKeys'
import styles from './ContentApp.module.css'

const SCAN_INTERVAL_MS = 2500

function makeHistoryEntry(text, result) {
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    verdict: result.verdict,
    snippet: text.slice(0, 90),
    date: new Date().toLocaleDateString('es-CL', { day: '2-digit', month: 'short' }),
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

  const seenElements = useRef(new WeakSet())

  // Cargar configuración y mantenerla sincronizada si cambia desde el popup
  useEffect(() => {
    let cancelled = false
    ;(async () => {
      const stored = await storageGet(STORAGE_KEYS.AUTO_DETECT, DEFAULT_SETTINGS.autoDetect)
      const storedSensitivity = await storageGet(STORAGE_KEYS.SENSITIVITY, DEFAULT_SETTINGS.sensitivity)
      if (!cancelled) {
        setAutoDetect(stored)
        setSensitivity(storedSensitivity)
      }
    })()
    const offAuto = onStorageChange(STORAGE_KEYS.AUTO_DETECT, (v) => setAutoDetect(v ?? DEFAULT_SETTINGS.autoDetect))
    const offSens = onStorageChange(STORAGE_KEYS.SENSITIVITY, (v) => setSensitivity(v ?? DEFAULT_SETTINGS.sensitivity))
    return () => {
      cancelled = true
      offAuto()
      offSens()
    }
  }, [])

  const appendToHistory = useCallback(async (entry) => {
    const current = await storageGet(STORAGE_KEYS.HISTORY, [])
    await storageSet(STORAGE_KEYS.HISTORY, [entry, ...current].slice(0, 100))
  }, [])

  // Escaneo periódico del feed (Capa 1: filtro local antes de "analizar" nada)
  useEffect(() => {
    if (!autoDetect) {
      setButtonStatus((s) => (s === 'scanning' ? 'idle' : s))
      return
    }

    const interval = setInterval(() => {
      const fresh = findNewPosts(seenElements.current)
      if (fresh.length === 0) return

      setButtonStatus((s) => (s === 'alert' ? s : 'scanning'))

      const suspicious = fresh.filter((post) => looksSuspicious(post.text, sensitivity))

      if (suspicious.length > 0) {
        const detections = suspicious.map((post) => ({
          text: post.text,
          result: simulateVerification(post.text),
        }))

        detections.forEach(({ text, result }) => {
          appendToHistory(makeHistoryEntry(text, result))
        })

        setQueue((prev) => [...prev, ...detections])
        setButtonStatus('alert')
      } else {
        setButtonStatus((s) => (s === 'alert' ? s : 'idle'))
      }
    }, SCAN_INTERVAL_MS)

    return () => clearInterval(interval)
  }, [autoDetect, sensitivity, appendToHistory])

  const handleActivate = useCallback((hasAlerts) => {
    if (hasAlerts && queue.length > 0) {
      const [first] = queue
      setActivePanel({ sourceText: first.text, result: first.result, fromQueue: true })
      return
    }

    // Sin detecciones pendientes: verificación manual forzada por el usuario
    const focused = findFocusedPost()
    if (focused) {
      const result = simulateVerification(focused.text)
      appendToHistory(makeHistoryEntry(focused.text, result))
      setActivePanel({ sourceText: focused.text, result, fromQueue: false })
    }
  }, [queue, appendToHistory])

  // Pasa a la siguiente detección de la cola sin cerrar el panel.
  const handleNext = useCallback(() => {
    setQueue((prev) => {
      const rest = prev.slice(1)
      if (rest.length > 0) {
        setActivePanel({ sourceText: rest[0].text, result: rest[0].result, fromQueue: true })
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
    <div className={styles.root}>
      <FloatingButton
        status={buttonStatus}
        alertCount={queue.length}
        onActivate={handleActivate}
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