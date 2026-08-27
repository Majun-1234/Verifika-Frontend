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
  const [queue, setQueue] = useState([]) // detecciones automáticas pendientes de revisar
  const [buttonStatus, setButtonStatus] = useState('idle')
  const [panelResult, setPanelResult] = useState(null)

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
        const detections = suspicious.map((post) => {
          const result = simulateVerification(post.text)
          return { text: post.text, result }
        })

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
      const [next, ...rest] = queue
      setPanelResult(next.result)
      setQueue(rest)
      if (rest.length === 0) setButtonStatus('idle')
      return
    }

    // Sin detecciones pendientes: verificación manual forzada por el usuario
    const focused = findFocusedPost()
    if (focused) {
      const result = simulateVerification(focused.text)
      appendToHistory(makeHistoryEntry(focused.text, result))
      setPanelResult(result)
    }
  }, [queue, appendToHistory])

  return (
    <div className={styles.root}>
      <FloatingButton
        status={buttonStatus}
        alertCount={queue.length}
        onActivate={handleActivate}
      />

      {panelResult && (
        <div className={styles.overlay} onClick={() => setPanelResult(null)}>
          <div onClick={(e) => e.stopPropagation()}>
            <ResultPanel {...panelResult} onClose={() => setPanelResult(null)} />
          </div>
        </div>
      )}
    </div>
  )
}