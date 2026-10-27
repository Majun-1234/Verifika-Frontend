// Resultados simulados. Se reemplazarán por la llamada real al backend
// (OCR + IA + búsqueda de fuentes) cuando esa pieza esté lista.
export const MOCK_RESULTS = {
  trust: {
    verdict: 'trust',
    confidence: 88,
    explanation:
      'Esta afirmación coincide con reportes de 3 fuentes confiables independientes.',
    evidence:
      'El comunicado oficial citado en la publicación fue confirmado por dos agencias de noticias y el sitio institucional correspondiente, sin contradicciones relevantes entre ellos.',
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
    ],
  },
  caution: {
    verdict: 'caution',
    confidence: 54,
    explanation:
      'Parte de la información coincide con fuentes reales, pero el titular exagera el contexto original.',
    evidence:
      'El dato numérico citado es correcto, pero proviene de un estudio preliminar no revisado por pares.',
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
      'El contenido fue identificado como manipulado y el hecho descrito no ocurrió según fuentes verificadas.',
    evidence:
      'Un análisis inverso muestra que corresponde a un evento distinto ocurrido previamente. No existen reportes de medios confiables sobre el hecho descrito.',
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
    ],
  },
  neutral: {
    verdict: 'neutral',
    confidence: 31,
    explanation:
      'No se encontraron suficientes fuentes confiables para confirmar o descartar esta afirmación.',
    evidence:
      'La publicación describe un evento muy reciente. Aún no hay cobertura de medios establecidos disponible para contrastarla.',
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

const VERDICT_CYCLE = ['alert', 'caution', 'neutral', 'trust']

function hashText(text) {
  let hash = 0
  for (let i = 0; i < text.length; i++) {
    hash = (hash * 31 + text.charCodeAt(i)) >>> 0
  }
  return hash
}

/**
 * Simula el veredicto de un texto. Determinístico por contenido (el mismo
 * texto siempre da el mismo resultado durante la sesión), para que la demo
 * se sienta consistente mientras no existe el backend real.
 */
export function simulateVerification(text) {
  const key = VERDICT_CYCLE[hashText(text) % VERDICT_CYCLE.length]
  const now = new Date()
  return {
    ...MOCK_RESULTS[key],
    analyzedAt: now.toLocaleTimeString('es-CL', {
      hour: '2-digit',
      minute: '2-digit',
    }),
  }
}
