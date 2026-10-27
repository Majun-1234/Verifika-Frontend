import { useState } from 'react'
import FloatingButton from './components/FloatingButton'
import ResultPanel from './components/ResultPanel'
import HistoryPanel from './components/HistoryPanel'
import SettingsPanel from './components/SettingsPanel'
import { verifyClaim } from './lib/apiClient'
import styles from './App.module.css'

const MOCK_RESULTS = {
  trust: {
    verdict: 'trust',
    confidence: 88,
    explanation:
      'Esta afirmación coincide con reportes de 3 fuentes confiables independientes.',
    evidence:
      'El comunicado oficial citado en la publicación fue confirmado por dos agencias de noticias y el sitio institucional correspondiente, sin contradicciones relevantes entre ellos.',
    analyzedAt: 'hace 2 minutos',
    sources: [
      {
        name: 'Cobertura oficial del anuncio',
        domain: 'reuters.com',
        url: 'https://reuters.com',
        stance: 'supports',
      },
      {
        name: 'Nota institucional',
        domain: 'gob.cl',
        url: 'https://gob.cl',
        stance: 'supports',
      },
      {
        name: 'Verificación cruzada',
        domain: 'efe.com',
        url: 'https://efe.com',
        stance: 'context',
      },
    ],
  },
  caution: {
    verdict: 'caution',
    confidence: 54,
    explanation:
      'Parte de la información coincide con fuentes reales, pero el titular exagera el contexto original.',
    evidence:
      'El dato numérico citado es correcto, pero proviene de un estudio preliminar no revisado por pares. La publicación lo presenta como un hallazgo confirmado.',
    analyzedAt: 'hace 5 minutos',
    sources: [
      {
        name: 'Estudio original (preprint)',
        domain: 'medrxiv.org',
        url: 'https://medrxiv.org',
        stance: 'context',
      },
      {
        name: 'Análisis del dato citado',
        domain: 'maldita.es',
        url: 'https://maldita.es',
        stance: 'contradicts',
      },
    ],
  },
  alert: {
    verdict: 'alert',
    confidence: 91,
    explanation:
      'La imagen fue identificada como manipulada y el hecho descrito no ocurrió según fuentes verificadas.',
    evidence:
      'Un análisis inverso de la imagen muestra que corresponde a un evento distinto ocurrido en 2019. No existen reportes de medios confiables sobre el hecho descrito en la publicación.',
    analyzedAt: 'hace 1 minuto',
    sources: [
      {
        name: 'Desmentido oficial',
        domain: 'afp.com',
        url: 'https://afp.com',
        stance: 'contradicts',
      },
      {
        name: 'Búsqueda inversa de imagen',
        domain: 'tineye.com',
        url: 'https://tineye.com',
        stance: 'contradicts',
      },
      {
        name: 'Cobertura del evento real (2019)',
        domain: 'bbc.com',
        url: 'https://bbc.com',
        stance: 'context',
      },
    ],
  },
  neutral: {
    verdict: 'neutral',
    confidence: 31,
    explanation:
      'No se encontraron suficientes fuentes confiables para confirmar o descartar esta afirmación.',
    evidence:
      'La publicación describe un evento muy reciente. Aún no hay cobertura de medios establecidos ni registros oficiales disponibles para contrastarla.',
    analyzedAt: 'hace 30 segundos',
    sources: [
      {
        name: 'Búsqueda sin resultados concluyentes',
        domain: 'google.com',
        url: 'https://google.com',
        stance: 'context',
      },
    ],
  },
}

// Simula lo que tendría la extensión: varias "detecciones" en cola.
const MOCK_QUEUE = [
  {
    text: 'URGENTE: lo que no te cuentan sobre la nueva ley, compártelo antes de que lo borren!!',
    result: MOCK_RESULTS.alert,
  },
  {
    text: 'Estudio revela que tomar café reduce el riesgo de enfermedades cardíacas en un 40%',
    result: MOCK_RESULTS.caution,
  },
]

// Simula el historial que vendría almacenado (US15).
const INITIAL_HISTORY = [
  {
    id: 'h1',
    verdict: 'alert',
    snippet: 'Video muestra "explosión en el centro" ocurrida ayer...',
    date: '26 ago',
    resultKey: 'alert',
    thumbnailText: 'V',
  },
  {
    id: 'h2',
    verdict: 'caution',
    snippet: 'Estudio revela que tomar café reduce el riesgo de...',
    date: '25 ago',
    resultKey: 'caution',
    thumbnailText: 'E',
  },
  {
    id: 'h3',
    verdict: 'trust',
    snippet: 'Ministerio confirma nueva fecha para el feriado...',
    date: '24 ago',
    resultKey: 'trust',
    thumbnailText: 'M',
  },
  {
    id: 'h4',
    verdict: 'neutral',
    snippet: 'Usuario asegura haber visto ovni sobre la ciudad...',
    date: '22 ago',
    resultKey: 'neutral',
    thumbnailText: 'U',
  },
]

export default function App() {
  const [mode, setMode] = useState('mock')
  const [text, setText] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')

  const verifyLocal = async (event) => {
    event.preventDefault()
    if (pending) return
    setError('')
    setActivePanel(null)
    setView(null)
    if (import.meta.env.VITE_API_BASE_URL !== 'http://127.0.0.1:7071') {
      setError(
        'El modo local requiere VITE_API_BASE_URL=http://127.0.0.1:7071. No se envió la solicitud.'
      )
      return
    }
    setPending(true)
    try {
      const result = await verifyClaim(text)
      setActivePanel({ sourceText: text, result, fromQueue: false })
      setView('result')
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'No se pudo completar la solicitud local.'
      )
    } finally {
      setPending(false)
    }
  }

  // Controles de la demo (en la extensión real esto vendría del content script)
  const [buttonStatus, setButtonStatus] = useState('idle')
  const [queue, setQueue] = useState([])
  const [view, setView] = useState(null) // null | 'result' | 'history' | 'settings'
  const [activePanel, setActivePanel] = useState(null) // { sourceText, result, fromQueue } | null
  const [history, setHistory] = useState(INITIAL_HISTORY)
  const [autoDetect, setAutoDetect] = useState(true)
  const [sensitivity, setSensitivity] = useState('medium')

  const handleActivate = (hasAlerts) => {
    if (hasAlerts && queue.length > 0) {
      const [first] = queue
      setActivePanel({
        sourceText: first.text,
        result: first.result,
        fromQueue: true,
      })
      setView('result')
      return
    }
    setActivePanel({
      sourceText: 'Publicación enfocada en pantalla (verificación manual).',
      result: MOCK_RESULTS.neutral,
      fromQueue: false,
    })
    setView('result')
  }

  const handleNext = () => {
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
        setView(null)
        setButtonStatus('idle')
      }
      return rest
    })
  }

  const handleClosePanel = () => {
    if (activePanel?.fromQueue) {
      setQueue((prev) => {
        const rest = prev.slice(1)
        setButtonStatus(rest.length > 0 ? 'alert' : 'idle')
        return rest
      })
    }
    setActivePanel(null)
    setView(null)
  }

  const simulateScan = () => {
    setButtonStatus('scanning')
    setTimeout(() => {
      setQueue(MOCK_QUEUE)
      setButtonStatus('alert')
    }, 1400)
  }

  const reset = () => {
    setButtonStatus('idle')
    setQueue([])
    setActivePanel(null)
    setView(null)
  }

  const openHistoryItem = (item) => {
    setActivePanel({
      sourceText: item.snippet,
      result: MOCK_RESULTS[item.resultKey],
      fromQueue: false,
    })
    setView('result')
  }

  const deleteHistoryItem = (id) => {
    setHistory((prev) => prev.filter((h) => h.id !== id))
  }

  const clearHistory = () => setHistory([])

  return (
    <div className={styles.stage}>
      {/* Panel de control de la demo — no es parte del producto */}
      <div className={styles.devControls}>
        <label htmlFor="demo-mode">Modo de prueba</label>
        <select
          id="demo-mode"
          value={mode}
          disabled={pending}
          onChange={(event) => {
            setMode(event.target.value)
            setError('')
            reset()
          }}
        >
          <option value="mock">Simulado</option>
          <option value="local">Backend local</option>
        </select>
        {mode === 'mock' && (
          <>
            <span className={styles.devLabel}>Simular</span>
            <button className={styles.devButton} onClick={simulateScan}>
              Detectar contenido dudoso
            </button>
            <button
              className={styles.devButton}
              onClick={() => setView('history')}
            >
              Abrir historial
            </button>
            <button
              className={styles.devButton}
              onClick={() => setView('settings')}
            >
              Abrir configuración
            </button>
            <button className={styles.devButton} onClick={reset}>
              Reiniciar
            </button>
          </>
        )}
      </div>

      {mode === 'local' && (
        <form
          className={styles.localForm}
          onSubmit={verifyLocal}
          aria-busy={pending}
        >
          <h1>Probar el backend local</h1>
          <p>
            Usa texto sintético. Sin claves de proveedores, una entrada válida
            debe mostrar el error del backend.
          </p>
          <label htmlFor="verification-text">Texto de prueba</label>
          <textarea
            id="verification-text"
            rows={5}
            value={text}
            disabled={pending}
            onChange={(event) => setText(event.target.value)}
          />
          <button className={styles.devButton} type="submit" disabled={pending}>
            {pending ? 'Verificando…' : 'Verificar en backend local'}
          </button>
          {error && (
            <p className={styles.error} role="alert">
              {error}
            </p>
          )}
        </form>
      )}

      {/* Feed simulado, como contexto de una red social */}
      {mode === 'mock' && (
        <div className={styles.mockFeed}>
          {['Publicación 1', 'Publicación 2', 'Publicación 3'].map((p) => (
            <div key={p} className={styles.mockPost}>
              <div className={styles.mockAvatar} />
              <div className={styles.mockLines}>
                <div className={styles.mockLine} style={{ width: '40%' }} />
                <div className={styles.mockLine} style={{ width: '90%' }} />
                <div className={styles.mockLine} style={{ width: '70%' }} />
              </div>
            </div>
          ))}
        </div>
      )}

      {mode === 'mock' && (
        <FloatingButton
          status={buttonStatus}
          alertCount={queue.length}
          onActivate={handleActivate}
        />
      )}

      {view && (
        <div className={styles.panelOverlay} onClick={handleClosePanel}>
          <div onClick={(e) => e.stopPropagation()}>
            {view === 'result' && activePanel && (
              <ResultPanel
                {...activePanel.result}
                sourceText={activePanel.sourceText}
                remainingCount={activePanel.fromQueue ? queue.length - 1 : 0}
                onNext={handleNext}
                onClose={handleClosePanel}
              />
            )}
            {view === 'history' && (
              <HistoryPanel
                items={history}
                onSelect={openHistoryItem}
                onDelete={deleteHistoryItem}
                onClearAll={clearHistory}
              />
            )}
            {view === 'settings' && (
              <SettingsPanel
                autoDetect={autoDetect}
                onAutoDetectChange={setAutoDetect}
                sensitivity={sensitivity}
                onSensitivityChange={setSensitivity}
                onClearHistory={clearHistory}
                historyCount={history.length}
              />
            )}
          </div>
        </div>
      )}
    </div>
  )
}
