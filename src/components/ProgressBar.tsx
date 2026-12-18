interface ProgressBarProps {
  /** What is happening, e.g. "Reading run1.csv…". */
  label: string
  /** 0 to 1, or null when the length of the work is not known. */
  fraction: number | null
  onCancel?: () => void
}

/** A progress bar with an optional Cancel button. */
export default function ProgressBar({ label, fraction, onCancel }: ProgressBarProps) {
  const percent = fraction === null ? null : Math.round(Math.min(1, Math.max(0, fraction)) * 100)
  return (
    <div className="progress" style={{ margin: '12px 0' }}>
      <div className="hint" style={{ marginTop: 0 }}>
        {label}
      </div>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent ?? undefined}
        style={{ height: 8, background: 'var(--border, #33384a)', borderRadius: 4, overflow: 'hidden' }}
      >
        <div
          style={{
            height: '100%',
            width: percent === null ? '100%' : `${percent}%`,
            opacity: percent === null ? 0.45 : 1,
            background: 'var(--accent, #6ea8ff)',
            transition: 'width 0.15s',
          }}
        />
      </div>
      {onCancel && (
        <button type="button" className="secondary" style={{ width: 'auto', marginTop: 8 }} onClick={onCancel}>
          Cancel
        </button>
      )}
    </div>
  )
}
