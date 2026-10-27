import { useState } from 'react'
import StatusRing from './StatusRing'
import SourceChip from './SourceChip'
import styles from './ResultPanel.module.css'

const VERDICT_HEADLINES = {
  trust: 'Información probablemente confiable',
  caution: 'Información cuestionable',
  alert: 'Información probablemente falsa',
  neutral: 'No fue posible concluir',
}

/**
 * Panel de resultado (US12, US13, US09, US20).
 * Muestra el veredicto, una explicación breve y las fuentes clave,
 * con un detalle expandible para quien quiera profundizar.
 *
 * sourceText: fragmento de la publicación que originó el análisis (contexto).
 * remainingCount + onNext: cuando viene de una cola de detecciones automáticas,
 * permite pasar a la siguiente sin cerrar el panel.
 */
export default function ResultPanel({
  verdict = 'caution',
  confidence = 62,
  explanation,
  sources = [],
  evidence,
  analyzedAt,
  sourceText,
  remainingCount = 0,
  onNext,
  onClose,
}) {
  const [expanded, setExpanded] = useState(false)

  return (
    <section className={styles.panel} aria-label="Resultado de la verificación">
      <header className={styles.header}>
        <span className={styles.eyebrow}>Verifika</span>
        {onClose && (
          <button
            className={styles.close}
            onClick={onClose}
            aria-label="Cerrar panel"
          >
            ×
          </button>
        )}
      </header>

      {sourceText && (
        <blockquote className={styles.sourceQuote}>
          “
          {sourceText.length > 160
            ? `${sourceText.slice(0, 160)}…`
            : sourceText}
          ”
        </blockquote>
      )}

      <div className={styles.verdictBlock}>
        <StatusRing verdict={verdict} confidence={confidence} />
        <div className={styles.verdictText}>
          <h2 className={styles.headline}>{VERDICT_HEADLINES[verdict]}</h2>
          <p className={styles.explanation}>{explanation}</p>
        </div>
      </div>

      {sources.length > 0 && (
        <div className={styles.sourcesBlock}>
          <span className={styles.blockLabel}>Fuentes clave</span>
          <div className={styles.sourcesList}>
            {sources.slice(0, 3).map((s) => (
              <SourceChip key={s.url} {...s} />
            ))}
          </div>
        </div>
      )}

      <button
        className={styles.expandToggle}
        onClick={() => setExpanded((v) => !v)}
        aria-expanded={expanded}
      >
        {expanded ? 'Ocultar detalle' : 'Ver más detalle'}
        <span className={styles.chevron} data-open={expanded}>
          ⌄
        </span>
      </button>

      {expanded && (
        <div className={styles.detail}>
          {evidence && (
            <div className={styles.detailSection}>
              <span className={styles.blockLabel}>Evidencia utilizada</span>
              <p className={styles.detailText}>{evidence}</p>
            </div>
          )}
          {sources.length > 3 && (
            <div className={styles.detailSection}>
              <span className={styles.blockLabel}>Otras fuentes</span>
              <div className={styles.sourcesList}>
                {sources.slice(3).map((s) => (
                  <SourceChip key={s.url} {...s} />
                ))}
              </div>
            </div>
          )}
          {analyzedAt && (
            <p className={styles.timestamp}>Analizado {analyzedAt}</p>
          )}
        </div>
      )}

      {remainingCount > 0 && onNext && (
        <button className={styles.nextButton} onClick={onNext}>
          Siguiente detección ({remainingCount} más)
          <span aria-hidden="true">→</span>
        </button>
      )}

      <p className={styles.disclaimer}>
        Es una estimación del modelo, no una garantía de veracidad.
      </p>
    </section>
  )
}
