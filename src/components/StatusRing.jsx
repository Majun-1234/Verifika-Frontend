import styles from './StatusRing.module.css'

const VERDICT_CONFIG = {
  trust: { label: 'Probablemente confiable', icon: '✓' },
  caution: { label: 'Información cuestionable', icon: '?' },
  alert: { label: 'Probablemente falsa', icon: '!' },
  neutral: { label: 'No concluyente', icon: '…' },
}

/**
 * Anillo circular que comunica el veredicto y el nivel de confianza
 * del análisis mediante un arco de progreso coloreado.
 */
export default function StatusRing({ verdict = 'neutral', confidence = 0 }) {
  const config = VERDICT_CONFIG[verdict] ?? VERDICT_CONFIG.neutral
  const radius = 54
  const circumference = 2 * Math.PI * radius
  const offset = circumference * (1 - confidence / 100)

  return (
    <div className={styles.wrap}>
      <svg viewBox="0 0 128 128" className={styles.svg} role="img" aria-label={`${config.label}, ${confidence}% de confianza`}>
        <circle cx="64" cy="64" r={radius} className={styles.track} />
        <circle
          cx="64"
          cy="64"
          r={radius}
          className={styles[`arc-${verdict}`]}
          strokeDasharray={circumference}
          strokeDashoffset={offset}
        />
      </svg>
      <div className={styles.center}>
        <span className={styles[`icon-${verdict}`]}>{config.icon}</span>
        <span className={styles.confidence}>{confidence}%</span>
      </div>
    </div>
  )
}
