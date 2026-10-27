import styles from './HistoryItem.module.css'

const VERDICT_LABEL = {
  trust: 'Confiable',
  caution: 'Cuestionable',
  alert: 'Falsa',
  neutral: 'No concluyente',
}

export default function HistoryItem({ item, onSelect, onDelete }) {
  return (
    <li className={styles.row}>
      <button className={styles.main} onClick={() => onSelect(item)}>
        <span
          className={styles.thumb}
          data-verdict={item.verdict}
          aria-hidden="true"
        >
          {item.thumbnailText ?? item.source?.[0]?.toUpperCase() ?? '?'}
        </span>

        <span className={styles.body}>
          <span className={styles.snippet}>{item.snippet}</span>
          <span className={styles.meta}>
            <span className={styles.verdictTag} data-verdict={item.verdict}>
              {VERDICT_LABEL[item.verdict]}
            </span>
            <span className={styles.dot} aria-hidden="true">
              ·
            </span>
            <span className={styles.date}>{item.date}</span>
          </span>
        </span>
      </button>

      <button
        className={styles.deleteButton}
        onClick={() => onDelete(item.id)}
        aria-label="Eliminar del historial"
      >
        ×
      </button>
    </li>
  )
}
