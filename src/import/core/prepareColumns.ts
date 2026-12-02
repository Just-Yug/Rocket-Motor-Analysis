import type { RawTable } from '../../types'
import { transposeWide } from './orientation'

/**
 * Turns an imported table into named columns of cells. Tables from the text reader
 * already have a header row; Excel tables might not, and might be laid out with one
 * variable per row.
 */
export interface PreparedColumns {
  headers: string[]
  /** columns[j] holds the data cells of column j; missing cells are empty strings. */
  columns: string[][]
}

function isNumberCell(c: string | undefined): boolean {
  const t = (c ?? '').trim()
  return t !== '' && Number.isFinite(Number(t))
}

// Few rows and many more columns than rows: each ROW is a variable (a raw sensor-log
// export with a row of times above a row of readings).
function isWide(table: RawTable): boolean {
  const rows = table.length
  const cols = table[0]?.length ?? 0
  return rows <= 6 && cols > rows * 3
}

export function prepareColumns(table: RawTable): PreparedColumns {
  if (table.length === 0) return { headers: [], columns: [] }

  if (isWide(table)) {
    const t = transposeWide(table, '.')
    const width = t.rows[0]?.length ?? table.length
    const headers = Array.from({ length: width }, (_, j) => t.header?.[j] || `Row ${j + 1}`)
    const columns = Array.from({ length: width }, (_, j) => t.rows.map((r) => r[j] ?? ''))
    return { headers, columns }
  }

  const first = table[0]
  const headerFound = first.some((c) => (c ?? '').trim() !== '' && !isNumberCell(c))
  const rows = headerFound ? table.slice(1) : table
  let width = 0
  for (const r of table) if (r.length > width) width = r.length
  const headers = Array.from({ length: width }, (_, j) =>
    headerFound && (first[j] ?? '').trim() !== '' ? first[j].trim() : `Column ${j + 1}`,
  )
  const columns = Array.from({ length: width }, (_, j) => rows.map((r) => r[j] ?? ''))
  return { headers, columns }
}
