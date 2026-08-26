import styles from './SourceChip.module.css'

export default function SourceChip({ name, domain, url, stance }) {
  const stanceLabel = {
    supports: 'Respalda',
    contradicts: 'Contradice',
    context: 'Da contexto',
  }[stance]

  return (
    <a
      href={url}
      target="_blank"
      rel="noreferrer"
      className={styles.chip}
    >
      <span className={styles.favicon} aria-hidden="true">
        {domain?.[0]?.toUpperCase() ?? '?'}
      </span>
      <span className={styles.text}>
        <span className={styles.name}>{name}</span>
        <span className={styles.domain}>{domain}</span>
      </span>
      {stanceLabel && (
        <span className={`${styles.stance} ${styles[`stance-${stance}`]}`}>
          {stanceLabel}
        </span>
      )}
    </a>
  )
}
