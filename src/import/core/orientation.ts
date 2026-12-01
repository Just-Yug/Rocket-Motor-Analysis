import { isNumeric } from './numbers'
import type { Decimal } from './numbers'

/**
 * "long": each column is a variable (the usual layout).
 * "wide": each row is a variable, e.g. a row of times above a row of readings.
 */
export type Orientation = 'long' | 'wide'

export function decideOrientation(rowCount: number, colCount: number): Orientation {
  return rowCount <= 20 && colCount >= Math.max(8, rowCount * 3) ? 'wide' : 'long'
}

function restMostlyNumeric(row: string[], decimal: Decimal): boolean {
  const end = Math.min(row.length, 201)
  let numeric = 0
  let total = 0
  for (let i = 1; i < end; i++) {
    if (row[i] === '') continue
    total++
    if (isNumeric(row[i], decimal)) numeric++
  }
  return total > 0 && numeric / total >= 0.8
}

/**
 * Turns a wide table (one variable per row) on its side so each variable becomes a
 * column. If every row starts with a text label, the labels become the headers.
 */
export function transposeWide(
  rows: string[][],
  decimal: Decimal,
): { header: string[] | null; rows: string[][]; ragged: boolean } {
  let minLen = Infinity
  let maxLen = 0
  for (const r of rows) {
    if (r.length < minLen) minLen = r.length
    if (r.length > maxLen) maxLen = r.length
  }
  const hasLabels = rows.every(
    (r) => r.length > 1 && r[0] !== '' && !isNumeric(r[0], decimal) && restMostlyNumeric(r, decimal),
  )
  const offset = hasLabels ? 1 : 0
  const out: string[][] = []
  for (let j = offset; j < minLen; j++) {
    const col: string[] = new Array(rows.length)
    for (let i = 0; i < rows.length; i++) col[i] = rows[i][j]
    out.push(col)
  }
  return {
    header: hasLabels ? rows.map((r) => r[0].trim()) : null,
    rows: out,
    ragged: minLen !== maxLen,
  }
}
