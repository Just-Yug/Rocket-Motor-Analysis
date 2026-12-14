import * as XLSX from 'xlsx'
import { makeDiagnostic } from '../../shared/errors'
import type { Diagnostic } from '../../shared/errors'
import type { RawTable, SheetSummary } from '../../types'
import { buildTableFromRows, tableDiagnostics } from '../core/tableFromRows'

/**
 * Reads an Excel workbook (.xlsx, .xls, .xlsm) into the same table form as a text file.
 * Only cell values are read: formulas are never evaluated, macros never run.
 */

/** Files larger than this are refused before parsing (until large-file handling arrives). */
export const EXCEL_MAX_BYTES = 50 * 1024 * 1024

export type ReadExcelResult =
  | { ok: true; table: RawTable; sheets: SheetSummary[]; selected: number; diagnostics: Diagnostic[] }
  | { ok: false; diagnostics: Diagnostic[] }

interface SheetScan {
  rows: string[][]
  numericCells: number
  dateCells: number
  errorCells: number
  mergedFilled: boolean
}

function describeSize(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

/** Picks the message for a workbook that could not be opened. */
export function failureDiagnostic(err: unknown, name: string): Diagnostic {
  const message = err instanceof Error ? err.message : String(err)
  const code = /password|encrypt/i.test(message) ? 'FILE_ENCRYPTED' : 'FILE_CORRUPT_WORKBOOK'
  return makeDiagnostic(code, { name }, { details: message })
}

/** Turns one worksheet into rows of text cells. Holes and error cells become ''. */
function scanSheet(ws: XLSX.WorkSheet, wantRows: boolean): SheetScan {
  let numericCells = 0
  let dateCells = 0
  let errorCells = 0
  let maxRow = -1
  let maxCol = -1
  const cells: Array<{ r: number; c: number; v: string }> = []

  for (const key of Object.keys(ws)) {
    if (key.charAt(0) === '!') continue
    const cell = ws[key] as XLSX.CellObject
    const { r, c } = XLSX.utils.decode_cell(key)
    let v = ''
    if (cell.t === 'n' && typeof cell.v === 'number' && Number.isFinite(cell.v)) {
      numericCells++
      v = String(cell.v)
      if (typeof cell.z === 'string' && XLSX.SSF.is_date(cell.z)) dateCells++
    } else if (cell.t === 's') {
      v = String(cell.v ?? '')
    } else if (cell.t === 'e') {
      errorCells++
    }
    if (v === '') continue
    if (r > maxRow) maxRow = r
    if (c > maxCol) maxCol = c
    if (wantRows) cells.push({ r, c, v })
  }

  if (!wantRows || maxRow < 0) {
    return { rows: [], numericCells, dateCells, errorCells, mergedFilled: false }
  }

  const rows: string[][] = Array.from({ length: maxRow + 1 }, () => new Array<string>(maxCol + 1).fill(''))
  for (const { r, c, v } of cells) rows[r][c] = v

  // Merged cells in the first non-empty row: copy the label across the cells it covers.
  let mergedFilled = false
  const firstRow = rows.findIndex((row) => row.some((v) => v !== ''))
  const merges = (ws['!merges'] ?? []) as XLSX.Range[]
  for (const m of merges) {
    if (m.s.r !== firstRow) continue
    const label = rows[firstRow][m.s.c] ?? ''
    if (label === '') continue
    for (let c = m.s.c + 1; c <= Math.min(m.e.c, maxCol); c++) {
      if (rows[firstRow][c] === '') {
        rows[firstRow][c] = label
        mergedFilled = true
      }
    }
  }
  return { rows, numericCells, dateCells, errorCells, mergedFilled }
}

/**
 * @param sheetIndex Open this sheet; leave out to let the app choose the sheet with the most numbers.
 */
export function readExcel(buffer: ArrayBuffer, fileName: string, sheetIndex?: number): ReadExcelResult {
  const name = fileName
  if (buffer.byteLength > EXCEL_MAX_BYTES) {
    return {
      ok: false,
      diagnostics: [
        makeDiagnostic('FILE_TOO_LARGE', { name, size: describeSize(buffer.byteLength), limit: describeSize(EXCEL_MAX_BYTES) }),
      ],
    }
  }

  let workbook: XLSX.WorkBook
  try {
    workbook = XLSX.read(buffer, {
      type: 'array',
      cellFormula: false,
      cellHTML: false,
      cellStyles: false,
      cellNF: true,
      cellDates: false,
      bookVBA: false,
      sheetStubs: false,
    })
  } catch (err) {
    return { ok: false, diagnostics: [failureDiagnostic(err, name)] }
  }

  const names = workbook.SheetNames ?? []
  if (names.length === 0) return { ok: false, diagnostics: [makeDiagnostic('EXCEL_NO_SHEETS', { name })] }

  const meta = workbook.Workbook?.Sheets ?? []
  const sheets: SheetSummary[] = []
  const scans: SheetScan[] = []
  for (let i = 0; i < names.length; i++) {
    const ws = workbook.Sheets[names[i]]
    const scan = ws ? scanSheet(ws, false) : { rows: [], numericCells: 0, dateCells: 0, errorCells: 0, mergedFilled: false }
    scans.push(scan)
    let rows = 0
    let cols = 0
    if (ws && ws['!ref']) {
      const range = XLSX.utils.decode_range(ws['!ref'])
      rows = range.e.r - range.s.r + 1
      cols = range.e.c - range.s.c + 1
    }
    sheets.push({ name: names[i], hidden: (meta[i]?.Hidden ?? 0) !== 0, rows, cols, numericCells: scan.numericCells })
  }

  const chosenByUser = sheetIndex !== undefined && sheetIndex >= 0 && sheetIndex < names.length
  let selected = chosenByUser ? (sheetIndex as number) : -1
  if (!chosenByUser) {
    const pick = (allowHidden: boolean): number => {
      let best = -1
      for (let i = 0; i < sheets.length; i++) {
        if (!allowHidden && sheets[i].hidden) continue
        if (sheets[i].numericCells > 0 && (best < 0 || sheets[i].numericCells > sheets[best].numericCells)) best = i
      }
      return best
    }
    selected = pick(false)
    if (selected < 0) selected = pick(true)
    if (selected < 0) selected = Math.max(0, sheets.findIndex((s) => !s.hidden))
  }

  const sheetName = names[selected]
  const full = scanSheet(workbook.Sheets[sheetName], true)
  const core = buildTableFromRows(full.rows, '.')
  if (!core.ok) {
    return {
      ok: false,
      diagnostics: [
        core.reason === 'no-table'
          ? makeDiagnostic('EXCEL_SHEET_EMPTY', { name, sheet: sheetName })
          : makeDiagnostic('TEXT_TOO_FEW_ROWS', { name, count: core.count }),
      ],
    }
  }

  const diagnostics: Diagnostic[] = []
  const withData = sheets.filter((s) => s.numericCells > 0)
  if (!chosenByUser && withData.length > 1) {
    diagnostics.push(makeDiagnostic('EXCEL_SHEET_AUTOSELECTED', { name, sheet: sheetName }))
  }
  const hiddenWithData = sheets.filter((s, i) => s.hidden && s.numericCells > 0 && i !== selected).length
  if (!chosenByUser && hiddenWithData > 0) {
    diagnostics.push(makeDiagnostic('EXCEL_HIDDEN_SHEETS_SKIPPED', { name, count: hiddenWithData }))
  }
  if (/\.xlsm$/i.test(name)) diagnostics.push(makeDiagnostic('EXCEL_MACROS_IGNORED', { name }))
  if (full.mergedFilled) diagnostics.push(makeDiagnostic('EXCEL_MERGED_HEADER', { name }))
  if (full.dateCells > 0) diagnostics.push(makeDiagnostic('EXCEL_DATES_AS_SERIAL', { name }))
  if (full.errorCells > 0) {
    diagnostics.push(makeDiagnostic('EXCEL_FORMULA_ERRORS', { name, sheet: sheetName, count: full.errorCells }))
  }
  diagnostics.push(...tableDiagnostics(core, name, '.'))

  return { ok: true, table: core.table, sheets, selected, diagnostics }
}
