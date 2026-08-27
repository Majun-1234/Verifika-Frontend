import { useState } from 'react'
import FloatingButton from './components/FloatingButton'
import ResultPanel from './components/ResultPanel'
import HistoryPanel from './components/HistoryPanel'
import styles from './App.module.css'

const MOCK_RESULTS = {
  trust: {
    verdict: 'trust',
    confidence: 88,
    explanation: 'Esta afirmación coincide con reportes de 3 fuentes confiables independientes.',
    evidence: 'El comunicado oficial citado en la publicación fue confirmado por dos agencias de noticias y el sitio institucional correspondiente, sin contradicciones relevantes entre ellos.',
    analyzedAt: 'hace 2 minutos',
    sources: [
      { name: 'Cobertura oficial del anuncio', domain: 'reuters.com', url: 'https://reuters.com', stance: 'supports' },
      { name: 'Nota institucional', domain: 'gob.cl', url: 'https://gob.cl', stance: 'supports' },
      { name: 'Verificación cruzada', domain: 'efe.com', url: 'https://efe.com', stance: 'context' },
    ],
  },
  caution: {
    verdict: 'caution',
    confidence: 54,
    explanation: 'Parte de la información coincide con fuentes reales, pero el titular exagera el contexto original.',
    evidence: 'El dato numérico citado es correcto, pero proviene de un estudio preliminar no revisado por pares. La publicación lo presenta como un hallazgo confirmado.',
    analyzedAt: 'hace 5 minutos',
    sources: [
      { name: 'Estudio original (preprint)', domain: 'medrxiv.org', url: 'https://medrxiv.org', stance: 'context' },
      { name: 'Análisis del dato citado', domain: 'maldita.es', url: 'https://maldita.es', stance: 'contradicts' },
    ],
  },
  alert: {
    verdict: 'alert',
    confidence: 91,
    explanation: 'La imagen fue identificada como manipulada y el hecho descrito no ocurrió según fuentes verificadas.',
    evidence: 'Un análisis inverso de la imagen muestra que corresponde a un evento distinto ocurrido en 2019. No existen reportes de medios confiables sobre el hecho descrito en la publicación.',
    analyzedAt: 'hace 1 minuto',
    sources: [
      { name: 'Desmentido oficial', domain: 'afp.com', url: 'https://afp.com', stance: 'contradicts' },
      { name: 'Búsqueda inversa de imagen', domain: 'tineye.com', url: 'https://tineye.com', stance: 'contradicts' },
      { name: 'Cobertura del evento real (2019)', domain: 'bbc.com', url: 'https://bbc.com', stance: 'context' },
    ],
  },
  neutral: {
    verdict: 'neutral',
    confidence: 31,
    explanation: 'No se encontraron suficientes fuentes confiables para confirmar o descartar esta afirmación.',
    evidence: 'La publicación describe un evento muy reciente. Aún no hay cobertura de medios establecidos ni registros oficiales disponibles para contrastarla.',
    analyzedAt: 'hace 30 segundos',
    sources: [
      { name: 'Búsqueda sin resultados concluyentes', domain: 'google.com', url: 'https://google.com', stance: 'context' },
    ],
  },
}

export default function App() {
  const [active, setActive] = useState('caution')

  return (
    <div className={styles.stage}>
      <div className={styles.switcher} role="tablist" aria-label="Estado de ejemplo">
        {Object.keys(MOCK_RESULTS).map((key) => (
          <button
            key={key}
            role="tab"
            aria-selected={active === key}
            className={styles.tab}
            data-active={active === key}
            onClick={() => setActive(key)}
          >
            {key}
          </button>
        ))}
      </div>

      <ResultPanel {...MOCK_RESULTS[active]} onClose={() => {}} />
    </div>
  )
}