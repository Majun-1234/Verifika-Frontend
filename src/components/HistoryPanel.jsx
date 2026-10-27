import HistoryItem from './HistoryItem'
import styles from './HistoryPanel.module.css'

/**
 * Panel de historial (US15, US16, US19).
 * Lista las verificaciones anteriores; onSelect abre el detalle de una,
 * onDelete elimina una entrada individual del historial.
 */
export default function HistoryPanel({
  items = [],
  onSelect,
  onDelete,
  onClearAll,
}) {
  return (
    <section className={styles.panel} aria-label="Historial de verificaciones">
      <header className={styles.header}>
        <h2 className={styles.title}>Historial</h2>
        {items.length > 0 && (
          <button className={styles.clearAll} onClick={onClearAll}>
            Borrar todo
          </button>
        )}
      </header>

      {items.length === 0 ? (
        <div className={styles.empty}>
          <span className={styles.emptyIcon} aria-hidden="true">
            🕓
          </span>
          <p className={styles.emptyText}>
            Todavía no has verificado ninguna publicación.
          </p>
        </div>
      ) : (
        <ul className={styles.list}>
          {items.map((item) => (
            <HistoryItem
              key={item.id}
              item={item}
              onSelect={onSelect}
              onDelete={onDelete}
            />
          ))}
        </ul>
      )}
    </section>
  )
}
