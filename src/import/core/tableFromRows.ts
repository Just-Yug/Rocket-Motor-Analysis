import { makeDiagnostic } from '../../shared/errors'
import type { Diagnostic } from '../../shared/errors'
import type { RawTable } from '../../types'
import { normalizeColumns } from './numbers'
import type { Decimal } from './numbers'
import { decideOrientation, transposeWide } from './orientation'
import type { Orientation } from './orientation'
import { locateTable } from './tableLocator'

/**
 * The part of reading a file that is the same for every format: turn rows of text cells
 * into a table with one column per variable and a row of column names on top. Text
 * files (after tokenizing) and Excel sheets both end up here.
 */

export interface TableCore {
  /** Row 0 holds the column names. */
  table: RawTable
  orientation: Orientation
  headerFound: boolean
  unitsFound: boolean
  /** Lines or rows of comments, titles or footers that were left out. */
  skippedLines: number
  /** Data rows, not counting the header. */
  rowCount: number
  columnCount: number
  /** How many separate blocks of numbers were found, and how many rows the used one has. */
  blocks: number
  blockRows: number
  /** Rows whose length differed from most rows. */
  ragged: number
}

export interface TableFromRowsOptions {
  /** Lines the caller already skipped before handing over the rows. */
  skippedBefore?: number
  /**
   * Column names that were written somewhere else, such as a "# time thrust" comment line.
   * Called only when the table has no header and nothing was skipped above it.
   */
  commentHeader?: (cols: number) => string[] | null
}

export type TableFromRowsResult =
  | ({ ok: true } & TableCore)
  | { ok: false; reason: 'no-table' }
  | { ok: false; reason: 'too-few-rows'; count: number }

function stripBrackets(s: string): string {
  return s.trim().replace(/^[[(]\s*|\s*[\])]$/g, '')
}

export function buildTableFromRows(
  rows: string[][],
  decimal: Decimal,
  options: TableFromRowsOptions = {},
): TableFromRowsResult {
  const located = locateTable(rows, decimal)
  if (!located) return { ok: false, reason: 'no-table' }

  let header = located.header
  let dataRows = located.rows
  let skippedLines = (options.skippedBefore ?? 0) + located.skippedBefore + located.skippedAfter
  let ragged = located.ragged

  const orientation = decideOrientation(dataRows.length, located.cols)
  if (orientation === 'wide') {
    const t = transposeWide(dataRows, decimal)
    header = t.header
    dataRows = t.rows
    if (t.ragged) ragged++
  } else if (!header && located.skippedBefore === 0 && options.commentHeader) {
    const found = options.commentHeader(located.cols)
    if (found) {
      header = found
      skippedLines -= 1
    }
  }

  if (dataRows.length < 2) return { ok: false, reason: 'too-few-rows', count: dataRows.length }

  const cellUnits = normalizeColumns(dataRows, decimal)
  const columnCount = orientation === 'wide' ? (dataRows[0]?.length ?? 0) : located.cols

  const unitsRow = orientation === 'long' ? located.units : null
  const labels: string[] = []
  for (let j = 0; j < columnCount; j++) {
    const base = (header?.[j] ?? '').trim()
    const label = base !== '' ? base : `Column ${j + 1}`
    const unit = stripBrackets(unitsRow?.[j] ?? '') || cellUnits[j] || ''
    labels.push(unit && !/[([]/.test(label) ? `${label} (${unit})` : label)
  }

  return {
    ok: true,
    table: [labels, ...dataRows],
    orientation,
    headerFound: header !== null,
    unitsFound: unitsRow !== null,
    skippedLines,
    rowCount: dataRows.length,
    columnCount,
    blocks: located.blocks,
    blockRows: located.rows.length,
    ragged,
  }
}

/** The messages that go with a table found by buildTableFromRows (same for text and Excel). */
export function tableDiagnostics(core: TableCore, name: string, decimal: Decimal): Diagnostic[] {
  const out: Diagnostic[] = []
  if (core.skippedLines > 0) out.push(makeDiagnostic('TEXT_LINES_SKIPPED', { name, count: core.skippedLines }))
  if (decimal === ',') out.push(makeDiagnostic('TEXT_DECIMAL_COMMA', { name }))
  if (core.orientation === 'wide') out.push(makeDiagnostic('TEXT_LAYOUT_TRANSPOSED', { name }))
  if (!core.headerFound) out.push(makeDiagnostic('TEXT_HEADER_ASSUMED', { name }))
  if (core.blocks > 1) {
    out.push(makeDiagnostic('TEXT_MULTIPLE_BLOCKS', { name, count: core.blocks, rows: core.blockRows }))
  }
  if (core.ragged > 0) out.push(makeDiagnostic('TEXT_RAGGED_ROWS', { name, count: core.ragged }))
  return out
}
