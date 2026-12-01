import { makeDiagnostic } from '../../shared/errors'
import type { Diagnostic, DiagnosticCode } from '../../shared/errors'
import type { RawTable } from '../../types'
import { detectDecimal, isNumeric, normalizeColumns } from '../core/numbers'
import type { Decimal } from '../core/numbers'
import { decideOrientation, transposeWide } from '../core/orientation'
import type { Orientation } from '../core/orientation'
import { locateTable } from '../core/tableLocator'
import { decodeBytes } from './decode'
import type { Encoding } from './decode'
import { detectDelimiter, stripCommentLines } from './dialect'
import { tokenize } from './tokenize'
import type { Delimiter } from './tokenize'

/**
 * Reads a delimited text file (CSV, TSV, TXT, DAT, LOG) into a table whose first row is
 * the column names and whose other rows are the data, one column per variable. Any
 * oddities found on the way are reported as diagnostics.
 */

export interface TextImportInfo {
  encoding: Encoding
  delimiter: Delimiter | null
  decimal: Decimal
  orientation: Orientation
  headerFound: boolean
  unitsFound: boolean
  /** Lines of comments, metadata or footers that were left out. */
  skippedLines: number
  /** Data rows, not counting the header. */
  rowCount: number
  columnCount: number
}

export type ReadTextResult =
  | { ok: true; table: RawTable; info: TextImportInfo; diagnostics: Diagnostic[] }
  | { ok: false; diagnostics: Diagnostic[] }

type Params = Record<string, string | number>

function fail(code: DiagnosticCode, params: Params, location?: string): ReadTextResult {
  return { ok: false, diagnostics: [makeDiagnostic(code, params, location ? { location } : {})] }
}

function sampleCells(rows: string[][], max = 20000): string[] {
  const out: string[] = []
  const step = Math.max(1, Math.floor(rows.length / 2000))
  for (let i = 0; i < rows.length && out.length < max; i += step) {
    for (const c of rows[i]) out.push(c)
  }
  return out
}

function stripBrackets(s: string): string {
  return s.trim().replace(/^[[(]\s*|\s*[\])]$/g, '')
}

export function readText(bytes: Uint8Array, fileName: string): ReadTextResult {
  const name = fileName
  const diagnostics: Diagnostic[] = []

  const decoded = decodeBytes(bytes)
  if (!decoded) return fail('FILE_NOT_TEXT', { name })
  if (decoded.text.trim() === '') return fail('FILE_EMPTY', { name })
  if (decoded.usedFallback) diagnostics.push(makeDiagnostic('FILE_ENCODING_FALLBACK', { name }))

  const stripped = stripCommentLines(decoded.text)
  const delimiter = stripped.sepHint ?? detectDelimiter(stripped.text)
  const { rows: tokens, unclosedQuoteLine } = tokenize(stripped.text, delimiter)
  if (unclosedQuoteLine !== null) {
    return fail('TEXT_UNCLOSED_QUOTE', { name }, `line ${unclosedQuoteLine}`)
  }

  const decimal = detectDecimal(sampleCells(tokens))
  const located = locateTable(tokens, decimal)
  if (!located) return fail('TEXT_NO_TABLE', { name })

  let header = located.header
  let dataRows = located.rows
  let skippedLines = stripped.skipped + located.skippedBefore + located.skippedAfter
  let ragged = located.ragged

  const orientation = decideOrientation(dataRows.length, located.cols)
  if (orientation === 'wide') {
    const t = transposeWide(dataRows, decimal)
    header = t.header
    dataRows = t.rows
    if (t.ragged) ragged++
  } else if (!header && located.skippedBefore === 0 && stripped.topComment) {
    // Column names written as a comment line, e.g. "# time thrust".
    const cells = tokenize(stripped.topComment, delimiter).rows[0] ?? []
    const looksLikeLabels = cells.every(
      (c) => c !== '' && c.length <= 30 && !c.includes(':') && !isNumeric(c, decimal),
    )
    if (cells.length === located.cols && looksLikeLabels) {
      header = cells
      skippedLines -= 1
    }
  }

  if (dataRows.length < 2) return fail('TEXT_TOO_FEW_ROWS', { name, count: dataRows.length })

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

  if (skippedLines > 0) diagnostics.push(makeDiagnostic('TEXT_LINES_SKIPPED', { name, count: skippedLines }))
  if (decimal === ',') diagnostics.push(makeDiagnostic('TEXT_DECIMAL_COMMA', { name }))
  if (orientation === 'wide') diagnostics.push(makeDiagnostic('TEXT_LAYOUT_TRANSPOSED', { name }))
  if (!header) diagnostics.push(makeDiagnostic('TEXT_HEADER_ASSUMED', { name }))
  if (located.blocks > 1) {
    diagnostics.push(
      makeDiagnostic('TEXT_MULTIPLE_BLOCKS', { name, count: located.blocks, rows: located.rows.length }),
    )
  }
  if (ragged > 0) diagnostics.push(makeDiagnostic('TEXT_RAGGED_ROWS', { name, count: ragged }))

  return {
    ok: true,
    table: [labels, ...dataRows],
    info: {
      encoding: decoded.encoding,
      delimiter,
      decimal,
      orientation,
      headerFound: header !== null,
      unitsFound: unitsRow !== null,
      skippedLines,
      rowCount: dataRows.length,
      columnCount,
    },
    diagnostics,
  }
}
