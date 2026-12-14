import type { SheetSummary } from '../types'

interface SheetPickerProps {
  sheets: SheetSummary[]
  /** Index into `sheets` of the sheet being shown. */
  value: number
  onChange: (index: number) => void
}

/** Lets the user switch between the worksheets of an Excel file. */
export default function SheetPicker({ sheets, value, onChange }: SheetPickerProps) {
  return (
    <div className="mapping-box">
      <div className="mapping-row">
        <span>Worksheet</span>
        <select aria-label="Worksheet" value={value} onChange={(e) => onChange(parseInt(e.target.value, 10))}>
          {sheets.map((s, i) =>
            s.rows > 0 ? (
              <option key={i} value={i}>
                {s.name}
                {s.hidden ? ' (hidden)' : ''} · {s.rows} rows
              </option>
            ) : null,
          )}
        </select>
      </div>
    </div>
  )
}
