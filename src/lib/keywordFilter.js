// Admisión local de textos potencialmente verificables; no estima su veracidad.
// Corre 100% en el navegador — es el filtro barato que decide qué pasa a análisis real.
// No busca ser perfecto: solo decide si vale la pena gastar una llamada al backend.
const ALERT_PATTERNS = [
  // Urgencia / llamado a compartir (clickbait clásico)
  /\burgente\b/i,
  /lo que no te (cuentan|quieren decir|dicen)/i,
  /lo est[aá]n ocultando/i,
  /nadie (te dice|habla de esto)/i,
  /compart[ei] antes de que lo borren/i,
  /\bimpactante\b/i,
  /no vas a creer/i,
  /!{2,}/, // signos de exclamación repetidos
  /[A-ZÁÉÍÓÚÑ]{8,}/, // secuencias largas en mayúsculas sostenidas

  // Atribución de autoridad sin fuente verificable (muy común en noticias falsas
  // "serias" que no suenan alarmistas pero inventan quién lo dijo)
  /estudio (revela|demuestra|confirma|asegura)/i,
  /seg[uú]n (un |nuevo )?estudio/i,
  /cient[ií]ficos (descubren|advierten|confirman|revelan)/i,
  /investigadores (descubren|confirman|advierten)/i,
  /expertos (advierten|confirman|revelan|aseguran)/i,
  /\b(la )?oms (confirma|advierte|alerta|prohíbe)/i,
  /gobierno (oculta|confirma|prohíbe|admite)/i,
  /ministerio de salud (confirma|advierte)/i,

  // Afirmaciones "milagro" o "peligro extremo" — típicas de salud/pseudociencia
  /cura (milagrosa|definitiva|natural)/i,
  /cura (el|la) (c[aá]ncer|diabetes|autismo)/i,
  /(provoca|causa) (c[aá]ncer|autismo|muerte)/i,
  /extremadamente peligroso/i,
  /prohibido en \d+ pa[ií]ses/i,
  /es (letal|mortal) (y|si)/i,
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

// A factual statement need not use sensationalist language. Require combined
// structural signals rather than admitting every post containing a number.
const QUANTITY =
  /(?:[$€£]\s*\d|\d[\d.,]*\s*(?:%|millones?\b|mil\b|pesos\b|d[oó]lares\b|euros\b|personas\b|habitantes\b|empleos\b|a[nñ]os\b|d[ií]as\b|kil[oó]metros\b|km\b|grados\b))/iu
const ECONOMIC =
  /\b(?:convenio colectivo|bonos?|ingresos?|salarios?|sueldos?|inflaci[oó]n|desempleo|pib|exportaciones|ventas|inversi[oó]n|presupuesto|tasa|poblaci[oó]n)\b/iu
const PREDICATE =
  /(?<!\p{L})(?:es|son|tiene|tienen|tarda|contiene|representa|representan|alcanza|alcanz[oó]|aument[oó]|aumentaron|creci[oó]|cay[oó]|disminuy[oó]|registra|registr[oó]|recibir[aá]n|recibieron|incluye|establece|acordaron|firmaron|aprob[oó]|aprobaron|anunci[oó]|anunciaron|public[oó]|publicaron|confirm[oó]|confirmaron|inaugur[oó]|gan[oó]|ocurri[oó])(?!\p{L})/iu
const REFERENCE =
  /\b(?:gobierno|congreso|ministerio|municipalidad|empresa|sindicato|trabajadores|universidad|hospital|tribunal|banco|informe|censo|ley|elecciones|tierra|sol|agua)\b/iu

function hasFactualSignals(text, sensitivity) {
  // Remove links from this heuristic: URL digits/keywords are not a claim.
  const prose = text.replace(/https?:\/\/\S+/giu, '').trim()
  if (prose.length < 25 || (prose.match(/\p{L}+/gu) || []).length < 5)
    return false
  // Standalone questions, wishes and opinions do not become factual merely
  // because they mention money. Other mixed posts remain a heuristic limitation.
  if (
    /^[¿?]|\?\s*$|^(?:yo creo|creo que|opino|ojal[aá]|me gustar[ií]a|en mi opini[oó]n)(?!\p{L})/iu.test(
      prose
    )
  )
    return false
  const quantity = QUANTITY.test(prose)
  const economic = ECONOMIC.test(prose)
  const predicate = PREDICATE.test(prose)
  const reference = REFERENCE.test(prose)
  if (sensitivity === 'low')
    return quantity && (economic || (predicate && reference))
  return (quantity && economic) || (predicate && (quantity || reference))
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

  const matches = ALERT_PATTERNS.filter((pattern) =>
    pattern.test(trimmed)
  ).length
  const required = REQUIRED_MATCHES[sensitivity] ?? REQUIRED_MATCHES.medium
  return matches >= required || hasFactualSignals(trimmed, sensitivity)
}
