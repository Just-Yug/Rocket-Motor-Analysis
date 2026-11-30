import type { Diagnostic } from '../shared/errors'

interface Props {
  diagnostics: Diagnostic[]
  /** When given, each message gets a dismiss button. */
  onDismiss?: (index: number) => void
}

const LABELS: Record<Diagnostic['severity'], string> = {
  error: 'Error',
  warning: 'Warning',
  notice: 'Notice',
}

export default function DiagnosticsPanel({ diagnostics, onDismiss }: Props) {
  if (diagnostics.length === 0) return null

  return (
    <div className="diagnostics">
      {diagnostics.map((d, i) => (
        <div
          key={`${d.code}-${i}`}
          className={`diagnostic diagnostic-${d.severity}`}
          role={d.severity === 'error' ? 'alert' : 'status'}
        >
          <div className="diagnostic-head">
            <span className="diagnostic-badge">{LABELS[d.severity]}</span>
            <strong className="diagnostic-title">{d.title}</strong>
            {onDismiss && (
              <button
                type="button"
                className="diagnostic-dismiss"
                aria-label={`Dismiss: ${d.title}`}
                onClick={() => onDismiss(i)}
              >
                ×
              </button>
            )}
          </div>
          <p className="diagnostic-message">{d.message}</p>
          {d.location && <p className="diagnostic-location">Where: {d.location}</p>}
          {d.hint && <p className="diagnostic-hint">{d.hint}</p>}
          {d.details && (
            <details className="diagnostic-details">
              <summary>Details</summary>
              <pre>{d.details}</pre>
            </details>
          )}
        </div>
      ))}
    </div>
  )
}
