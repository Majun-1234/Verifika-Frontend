// Señales textuales asociadas a titulares sensacionalistas o desinformación.
// Corre 100% en el navegador — es el filtro barato que decide qué pasa a análisis real.
const ALERT_PATTERNS = [
  /\burgente\b/i,
  /lo que no te (cuentan|quieren decir|dicen)/i,
  /lo est[aá]n ocultando/i,
  /compart[ei] antes de que lo borren/i,
  /\bimpactante\b/i,
  /no vas a creer/i,
  /!{2,}/, // signos de exclamación repetidos
  /[A-ZÁÉÍÓÚÑ]{8,}/, // secuencias largas en mayúsculas sostenidas
]

// Cuántas señales distintas se requieren según la sensibilidad configurada.
const REQUIRED_MATCHES = {
  low: 2,
  medium: 1,
  high: 1,
}

const MIN_LENGTH = {
  low: 25,
  medium: 15,
  high: 8,
}

/**
 * Evalúa si un texto amerita pasar a análisis real, según la sensibilidad
 * configurada por el usuario (US con Feature 1.3 / configuración de sensibilidad).
 */
export function looksSuspicious(text, sensitivity = 'medium') {
  if (!text) return false
  const trimmed = text.trim()
  const minLength = MIN_LENGTH[sensitivity] ?? MIN_LENGTH.medium
  if (trimmed.length < minLength) return false

  const matches = ALERT_PATTERNS.filter((pattern) => pattern.test(trimmed)).length
  const required = REQUIRED_MATCHES[sensitivity] ?? REQUIRED_MATCHES.medium
  return matches >= required
}