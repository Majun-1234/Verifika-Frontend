import { useState } from 'react'
import ToggleRow from './ToggleRow'
import styles from './SettingsPanel.module.css'

const SENSITIVITY_OPTIONS = [
  { value: 'low', label: 'Baja' },
  { value: 'medium', label: 'Media' },
  { value: 'high', label: 'Alta' },
]

/**
 * Panel de configuración (US17, US19, US20).
 * autoDetect: activa/desactiva el análisis automático en segundo plano.
 * sensitivity: umbral del filtro local de palabras/señales de alerta.
 * onClearHistory: acción de privacidad para borrar todo el historial almacenado.
 */
export default function SettingsPanel({
  autoDetect,
  onAutoDetectChange,
  sensitivity,
  onSensitivityChange,
  onClearHistory,
  historyCount = 0,
}) {
  const [confirmingClear, setConfirmingClear] = useState(false)

  const handleClearClick = () => {
    if (!confirmingClear) {
      setConfirmingClear(true)
      return
    }
    onClearHistory()
    setConfirmingClear(false)
  }

  return (
    <section className={styles.panel} aria-label="Configuración">
      <header className={styles.header}>
        <h2 className={styles.title}>Configuración</h2>
      </header>

      <div className={styles.section}>
        <ToggleRow
          id="auto-detect"
          label="Detección automática"
          description="Analiza publicaciones en segundo plano al detectar señales de alerta en el texto."
          checked={autoDetect}
          onChange={onAutoDetectChange}
        />
      </div>

      <div className={styles.section} data-disabled={!autoDetect}>
        <span className={styles.blockLabel}>Sensibilidad del filtro</span>
        <div
          className={styles.segmented}
          role="radiogroup"
          aria-label="Sensibilidad del filtro"
        >
          {SENSITIVITY_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              role="radio"
              aria-checked={sensitivity === opt.value}
              className={styles.segment}
              data-active={sensitivity === opt.value}
              disabled={!autoDetect}
              onClick={() => onSensitivityChange(opt.value)}
            >
              {opt.label}
            </button>
          ))}
        </div>
        <p className={styles.hint}>
          Más alta detecta más publicaciones dudosas, pero puede marcar
          contenido que en realidad es confiable.
        </p>
      </div>

      <div className={styles.section}>
        <span className={styles.blockLabel}>Privacidad</span>
        <p className={styles.privacyText}>
          El contenido que analizas se procesa para generar cada resultado y no
          se comparte con terceros fuera de las fuentes de verificación. Puedes
          borrar tu historial cuando quieras.
        </p>
        <button
          className={styles.dangerButton}
          onClick={handleClearClick}
          disabled={historyCount === 0}
        >
          {confirmingClear
            ? '¿Seguro? Toca para confirmar'
            : `Borrar historial (${historyCount})`}
        </button>
        {confirmingClear && (
          <button
            className={styles.cancelLink}
            onClick={() => setConfirmingClear(false)}
          >
            Cancelar
          </button>
        )}
      </div>

      <p className={styles.disclaimer}>
        Verifika es una herramienta de apoyo a la verificación, no una autoridad
        que determina automáticamente qué debes creer.
      </p>
    </section>
  )
}
