import DiagnosticsPanel from './components/DiagnosticsPanel'
import { detectionDiagnostics } from './analysis/detectionMessages'
import { makeDiagnostic } from './shared/errors'
import type { Test } from './types'
import { analyzeTest } from './utils'

interface MetricsPanelProps {
  test: Test
  /** Opens the trim tool so another burn can be chosen when the recording holds several. */
  onChooseBurn?: () => void
}

export default function MetricsPanel({ test, onChooseBurn }: MetricsPanelProps) {
  const { detection, metrics } = analyzeTest(test)
  const messages = detectionDiagnostics(detection, test.name)

  if (!metrics) {
    // Always say why: the specific reason from burn detection.
    const reasons = messages.length > 0 ? messages : [makeDiagnostic('DETECT_NO_BURN', { name: test.name })]
    return (
      <div style={{ marginTop: 12 }}>
        <DiagnosticsPanel diagnostics={reasons} />
      </div>
    )
  }

  return (
    <>
    {detection.burns.length > 1 && (
      <p className="hint" style={{ marginTop: 12 }}>
        Burn {detection.selected + 1} of {detection.burns.length}
        {onChooseBurn && (
          <>
            {' '}
            <button type="button" className="secondary" style={{ width: 'auto', marginTop: 0, padding: '4px 10px' }} onClick={onChooseBurn}>
              Choose burn…
            </button>
          </>
        )}
      </p>
    )}
    <div className="metrics">
      <div className="metric-card">
        <div className="label">Total Impulse</div>
        <div className="value">{metrics.totalImpulse.toFixed(2)} N·s</div>
      </div>
      <div className="metric-card">
        <div className="label">Peak Thrust</div>
        <div className="value">{metrics.peakThrust.toFixed(2)} N</div>
      </div>
      <div className="metric-card">
        <div className="label">Average Thrust</div>
        <div className="value">{metrics.averageThrust.toFixed(2)} N</div>
      </div>
      <div className="metric-card">
        <div className="label">Burn Time</div>
        <div className="value">{metrics.burnTime.toFixed(2)} s</div>
      </div>
      <div className="metric-card">
        <div className="label">Motor Classification</div>
        <div className="value">{metrics.motorClassification}</div>
      </div>
      <div className="metric-card">
        <div className="label">Motor Designation</div>
        <div className="value">{metrics.motorDesignation}</div>
      </div>
    </div>
    <DiagnosticsPanel diagnostics={messages} />
    </>
  )
}
