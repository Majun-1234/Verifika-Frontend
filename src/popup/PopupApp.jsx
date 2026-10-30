import DemoCredential from './DemoCredential.jsx'
import { useEffect, useState } from 'react'
import HistoryPanel from '../components/HistoryPanel'
import SettingsPanel from '../components/SettingsPanel'
import ResultPanel from '../components/ResultPanel'
import { storageGet, storageSet } from '../lib/storage'
import { STORAGE_KEYS, DEFAULT_SETTINGS } from '../lib/storageKeys'
import styles from './PopupApp.module.css'

export default function PopupApp() {
  const [tab, setTab] = useState('history')
  const [history, setHistory] = useState([])
  const [autoDetect, setAutoDetect] = useState(DEFAULT_SETTINGS.autoDetect)
  const [sensitivity, setSensitivity] = useState(DEFAULT_SETTINGS.sensitivity)
  const [openResult, setOpenResult] = useState(null)
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    ;(async () => {
      setHistory(await storageGet(STORAGE_KEYS.HISTORY, []))
      setAutoDetect(
        await storageGet(STORAGE_KEYS.AUTO_DETECT, DEFAULT_SETTINGS.autoDetect)
      )
      setSensitivity(
        await storageGet(STORAGE_KEYS.SENSITIVITY, DEFAULT_SETTINGS.sensitivity)
      )
      setLoaded(true)
    })()
  }, [])

  const updateAutoDetect = async (value) => {
    setAutoDetect(value)
    await storageSet(STORAGE_KEYS.AUTO_DETECT, value)
  }

  const updateSensitivity = async (value) => {
    setSensitivity(value)
    await storageSet(STORAGE_KEYS.SENSITIVITY, value)
  }

  const deleteHistoryItem = async (id) => {
    const next = history.filter((h) => h.id !== id)
    setHistory(next)
    await storageSet(STORAGE_KEYS.HISTORY, next)
  }

  const clearHistory = async () => {
    setHistory([])
    await storageSet(STORAGE_KEYS.HISTORY, [])
  }

  if (!loaded) return null

  if (openResult) {
    return (
      <div className={styles.app}>
        <ResultPanel {...openResult} onClose={() => setOpenResult(null)} />
      </div>
    )
  }

  return (
    <div className={styles.app}>
      <div className={styles.tabs} role="tablist">
        <button
          role="tab"
          aria-selected={tab === 'history'}
          className={styles.tab}
          data-active={tab === 'history'}
          onClick={() => setTab('history')}
        >
          Historial
        </button>
        <button
          role="tab"
          aria-selected={tab === 'settings'}
          className={styles.tab}
          data-active={tab === 'settings'}
          onClick={() => setTab('settings')}
        >
          Configuración
        </button>
      </div>

      {tab === 'history' && (
        <HistoryPanel
          items={history}
          onSelect={(item) => setOpenResult(item.resultData)}
          onDelete={deleteHistoryItem}
          onClearAll={clearHistory}
        />
      )}

      {tab === 'settings' && import.meta.env.VITE_AZURE_DEMO === 'true' && (
        <DemoCredential />
      )}
      {tab === 'settings' && import.meta.env.VITE_AZURE_DEMO !== 'true' && (
        <SettingsPanel
          autoDetect={autoDetect}
          onAutoDetectChange={updateAutoDetect}
          sensitivity={sensitivity}
          onSensitivityChange={updateSensitivity}
          onClearHistory={clearHistory}
          historyCount={history.length}
        />
      )}
    </div>
  )
}
