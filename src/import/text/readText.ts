import { makeDiagnostic } from '../../shared/errors'
import type { Diagnostic, DiagnosticCode } from '../../shared/errors'
import type { RawTable } from '../../types'
import { detectDecimal, isNumeric } from '../core/numbers'
import type { Decimal } from '../core/numbers'
import type { Orientation } from '../core/orientation'
import { buildTableFromRows, tableDiagnostics } from '../core/tableFromRows'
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
  const topComment = stripped.topComment
  const core = buildTableFromRows(tokens, decimal, {
    skippedBefore: stripped.skipped,
    commentHeader: topComment
      ? (cols) => {
          // Column names written as a comment line, e.g. "# time thrust".
          const cells = tokenize(topComment, delimiter).rows[0] ?? []
          const looksLikeLabels = cells.every(
            (c) => c !== '' && c.length <= 30 && !c.includes(':') && !isNumeric(c, decimal),
          )
          return cells.length === cols && looksLikeLabels ? cells : null
        }
      : undefined,
  })
  if (!core.ok) {
    return core.reason === 'no-table'
      ? fail('TEXT_NO_TABLE', { name })
      : fail('TEXT_TOO_FEW_ROWS', { name, count: core.count })
  }

  diagnostics.push(...tableDiagnostics(core, name, decimal))

  return {
    ok: true,
    table: core.table,
    info: {
      encoding: decoded.encoding,
      delimiter,
      decimal,
      orientation: core.orientation,
      headerFound: core.headerFound,
      unitsFound: core.unitsFound,
      skippedLines: core.skippedLines,
      rowCount: core.rowCount,
      columnCount: core.columnCount,
    },
    diagnostics,
  }
}
