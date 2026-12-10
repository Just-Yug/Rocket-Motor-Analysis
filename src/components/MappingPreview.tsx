interface Props {
  headers: string[]
  columns: string[][]
  /** Which column plays which part, to label its heading. */
  roles: Record<number, 'Time' | 'Thrust' | 'Pressure'>
}

const FIRST_ROWS = 4
const LAST_ROWS = 2

/** The first and last few rows of the file, so the user can see what they are mapping. */
export default function MappingPreview({ headers, columns, roles }: Props) {
  const rowCount = columns[0]?.length ?? 0
  const shown: (number | null)[] = []
  if (rowCount <= FIRST_ROWS + LAST_ROWS + 1) {
    for (let i = 0; i < rowCount; i++) shown.push(i)
  } else {
    for (let i = 0; i < FIRST_ROWS; i++) shown.push(i)
    shown.push(null)
    for (let i = rowCount - LAST_ROWS; i < rowCount; i++) shown.push(i)
  }

  return (
    <div className="preview-wrap">
      <table className="preview-table">
        <thead>
          <tr>
            {headers.map((h, j) => (
              <th key={j} className={roles[j] ? 'preview-role' : undefined} title={h}>
                {h}
                {roles[j] && <span className="preview-role-tag">{roles[j]}</span>}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {shown.map((row, k) =>
            row === null ? (
              <tr key={`gap-${k}`}>
                <td colSpan={Math.max(1, headers.length)} className="preview-gap">
                  … {rowCount - FIRST_ROWS - LAST_ROWS} more rows …
                </td>
              </tr>
            ) : (
              <tr key={row}>
                {headers.map((_, j) => (
                  <td key={j} className={roles[j] ? 'preview-role' : undefined} title={columns[j]?.[row]}>
                    {columns[j]?.[row] ?? ''}
                  </td>
                ))}
              </tr>
            ),
          )}
        </tbody>
      </table>
    </div>
  )
}
