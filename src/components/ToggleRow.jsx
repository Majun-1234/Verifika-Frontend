import styles from './ToggleRow.module.css'

export default function ToggleRow({
  label,
  description,
  checked,
  onChange,
  id,
}) {
  return (
    <div className={styles.row}>
      <div className={styles.text}>
        <label htmlFor={id} className={styles.label}>
          {label}
        </label>
        {description && <p className={styles.description}>{description}</p>}
      </div>
      <button
        id={id}
        role="switch"
        aria-checked={checked}
        className={styles.switch}
        data-checked={checked}
        onClick={() => onChange(!checked)}
      >
        <span className={styles.knob} />
      </button>
    </div>
  )
}
