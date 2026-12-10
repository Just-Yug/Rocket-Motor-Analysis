import { useMemo, useState } from 'react'
import DiagnosticsPanel from './components/DiagnosticsPanel'
import MappingPreview from './components/MappingPreview'
import { buildSeries } from './import/core/buildTest'
import { profileColumn } from './import/core/columnStats'
import { TIME_MODE_LABELS } from './import/core/mapping'
import type { Mapping } from './import/core/mapping'
import { prepareColumns } from './import/core/prepareColumns'
import { assumptionNotices, suggestMapping, suggestTimeMode } from './import/core/suggestMapping'
import type { TimeMode } from './import/core/timeParse'
import { PRESSURE_UNIT_LABELS, THRUST_UNIT_LABELS } from './import/core/units'
import type { PressureUnit, ThrustUnit } from './import/core/units'
import type { Diagnostic } from './shared/errors'
import type { ImportedFile, Test } from './types'

interface MappingWizardProps {
  file: ImportedFile
  /** notices: the warnings found while mapping, so they stay visible after plotting. */
  onConfirm: (test: Test, notices: Diagnostic[]) => void
  onCancel: () => void
}

const TIME_MODES = Object.keys(TIME_MODE_LABELS) as TimeMode[]
const THRUST_UNITS = Object.keys(THRUST_UNIT_LABELS) as ThrustUnit[]
const PRESSURE_UNITS = Object.keys(PRESSURE_UNIT_LABELS) as PressureUnit[]

const NONE = 'none'
const toCol = (v: string): number | null => (v === NONE ? null : parseInt(v, 10))
const fromCol = (c: number | null): string => (c === null ? NONE : String(c))

export default function MappingWizard({ file, onConfirm, onCancel }: MappingWizardProps) {
  const prepared = useMemo(() => prepareColumns(file.table), [file.table])
  const profiles = useMemo(
    () => prepared.columns.map((cells, j) => profileColumn(j, prepared.headers[j], cells)),
    [prepared],
  )
  const suggestion = useMemo(() => suggestMapping(prepared.headers, profiles), [prepared, profiles])

  const [mapping, setMapping] = useState<Mapping>(suggestion.mapping)
  const [rateText, setRateText] = useState('')
  const [factorText, setFactorText] = useState('1')
  const [offsetText, setOffsetText] = useState('0')

  const update = (patch: Partial<Mapping>) => setMapping((m) => ({ ...m, ...patch }))

  const result = useMemo(() => buildSeries(prepared.columns, mapping), [prepared, mapping])
  const notices = useMemo(() => assumptionNotices(mapping, suggestion), [mapping, suggestion])
  const shown = [...result.diagnostics, ...notices]

  const roles: Record<number, 'Time' | 'Thrust' | 'Pressure'> = {}
  if (mapping.timeCol !== null && mapping.timeMode !== 'rate') roles[mapping.timeCol] = 'Time'
  if (mapping.thrustCol !== null) roles[mapping.thrustCol] = 'Thrust'
  if (mapping.pressureCol !== null) roles[mapping.pressureCol] = 'Pressure'

  function handleConfirm() {
    if (!result.ok) return
    const test: Test = {
      id: `${file.name}-${Date.now()}`,
      name: file.name,
      time: result.time,
      thrust: result.thrust,
      ...(result.pressure ? { pressure: result.pressure } : {}),
      trimRange: null,
      source: result.source,
    }
    onConfirm(test, result.diagnostics.filter((d) => d.severity === 'warning'))
  }

  const columnOptions = prepared.headers.map((h, j) => (
    <option key={j} value={j}>
      {h || `Column ${j + 1}`}
    </option>
  ))

  return (
    <div className="mapping-box">
      <p className="panel-heading" style={{ marginBottom: 12 }}>
        Map columns for “{file.name}”
      </p>

      <MappingPreview headers={prepared.headers} columns={prepared.columns} roles={roles} />

      <div className="mapping-row">
        <span>Time source</span>
        <select
          aria-label="Time source"
          value={fromCol(mapping.timeCol)}
          onChange={(e) => {
            const col = toCol(e.target.value)
            if (col === null) update({ timeCol: null, timeMode: 'rate' })
            // Choosing a column after "None" switches back to the format that suits that column.
            else update({ timeCol: col, timeMode: mapping.timeMode === 'rate' ? suggestTimeMode(profiles[col]).mode : mapping.timeMode })
          }}
        >
          <option value={NONE}>None (use a sample rate)</option>
          {columnOptions}
        </select>
      </div>

      <div className="mapping-row">
        <span>Time format</span>
        <select
          aria-label="Time format"
          value={mapping.timeMode}
          onChange={(e) => update({ timeMode: e.target.value as TimeMode })}
        >
          {TIME_MODES.map((m) => (
            <option key={m} value={m}>
              {TIME_MODE_LABELS[m]}
            </option>
          ))}
        </select>
      </div>

      {mapping.timeMode === 'rate' && (
        <div className="mapping-row">
          <span>Sample rate (Hz)</span>
          <input
            aria-label="Sample rate (Hz)"
            type="number"
            min="0"
            step="any"
            value={rateText}
            placeholder="e.g. 100"
            onChange={(e) => {
              setRateText(e.target.value)
              const v = parseFloat(e.target.value)
              update({ sampleRateHz: Number.isFinite(v) ? v : null })
            }}
          />
        </div>
      )}

      <div className="mapping-row">
        <span>Thrust source</span>
        <select
          aria-label="Thrust source"
          value={fromCol(mapping.thrustCol)}
          onChange={(e) => update({ thrustCol: toCol(e.target.value) })}
        >
          <option value={NONE}>Choose a column…</option>
          {columnOptions}
        </select>
      </div>

      <div className="mapping-row">
        <span>Thrust unit</span>
        <select
          aria-label="Thrust unit"
          value={mapping.thrustUnit}
          onChange={(e) => update({ thrustUnit: e.target.value as ThrustUnit })}
        >
          {THRUST_UNITS.map((u) => (
            <option key={u} value={u}>
              {THRUST_UNIT_LABELS[u]}
            </option>
          ))}
        </select>
      </div>

      {mapping.thrustUnit === 'raw' && (
        <>
          <div className="mapping-row">
            <span>Newtons per unit</span>
            <input
              aria-label="Calibration factor"
              type="number"
              step="any"
              value={factorText}
              onChange={(e) => {
                setFactorText(e.target.value)
                update({ calibration: { ...mapping.calibration, factor: parseFloat(e.target.value) } })
              }}
            />
          </div>
          <div className="mapping-row">
            <span>Offset (N)</span>
            <input
              aria-label="Calibration offset"
              type="number"
              step="any"
              value={offsetText}
              onChange={(e) => {
                setOffsetText(e.target.value)
                update({ calibration: { ...mapping.calibration, offset: parseFloat(e.target.value) } })
              }}
            />
          </div>
        </>
      )}

      <label className="mapping-check">
        <input
          type="checkbox"
          checked={mapping.flipSign}
          onChange={(e) => update({ flipSign: e.target.checked })}
        />
        Flip sign (the sensor reads pushing as negative)
      </label>
      <label className="mapping-check">
        <input
          type="checkbox"
          checked={mapping.subtractBaseline}
          onChange={(e) => update({ subtractBaseline: e.target.checked })}
        />
        Subtract baseline (zero the reading before ignition)
      </label>

      <div className="mapping-row">
        <span>Pressure (optional)</span>
        <select
          aria-label="Pressure source"
          value={fromCol(mapping.pressureCol)}
          onChange={(e) => update({ pressureCol: toCol(e.target.value) })}
        >
          <option value={NONE}>None</option>
          {columnOptions}
        </select>
      </div>

      {mapping.pressureCol !== null && (
        <div className="mapping-row">
          <span>Pressure unit</span>
          <select
            aria-label="Pressure unit"
            value={mapping.pressureUnit}
            onChange={(e) => update({ pressureUnit: e.target.value as PressureUnit })}
          >
            {PRESSURE_UNITS.map((u) => (
              <option key={u} value={u}>
                {PRESSURE_UNIT_LABELS[u]}
              </option>
            ))}
          </select>
        </div>
      )}

      {result.ok && (
        <p className="hint mapping-report">
          {result.report.samples.toLocaleString('en-US')} samples · {Number(result.report.durationSeconds.toFixed(3))} s
          {result.report.sampleRateHz !== null && ` · about ${Number(result.report.sampleRateHz.toPrecision(3))} Hz`}
          {' · thrust '}
          {Number(result.report.thrustMin.toPrecision(4))} to {Number(result.report.thrustMax.toPrecision(4))} N
        </p>
      )}

      <DiagnosticsPanel diagnostics={shown} />

      <button onClick={handleConfirm} disabled={!result.ok}>
        Plot This Test
      </button>
      <button className="secondary" onClick={onCancel}>
        Cancel
      </button>
    </div>
  )
}
