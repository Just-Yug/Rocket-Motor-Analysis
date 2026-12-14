// Raw parsed file content: an array of rows, each row an array of string cell values.
// This is the intermediate form before column/row mapping (Issue 3) turns it into a Test.
export type RawTable = string[][]

// One worksheet of an Excel workbook, as listed in the Worksheet menu.
export interface SheetSummary {
  name: string
  hidden: boolean
  rows: number
  cols: number
  numericCells: number
}

export interface ImportedFile {
  name: string
  table: RawTable
  /** Excel files only: the raw workbook bytes, kept so another sheet can be opened. */
  buffer?: ArrayBuffer
  sheets?: SheetSummary[]
  /** Excel files only: which sheet `table` was read from (index into `sheets`). */
  sheetIndex?: number
}

export interface TrimRange {
  start: number
  end: number
}

// A single mapped, ready-to-plot motor test — matches SPEC.md §4 Data Model.
// time/thrust hold the FULL, untrimmed mapped data; trimRange (if set) defines
// the active window that all plotting and calculations should actually use —
// see applyTrim() in utils.ts.
export interface Test {
  id: string
  name: string
  /** Seconds, starting at 0. */
  time: number[]
  /** Newtons. */
  thrust: number[]
  /** Pascals, one value per time sample, when a pressure column was mapped. Not trimmed or used yet. */
  pressure?: number[]
  trimRange: TrimRange | null
  /** How the data was read from the file. */
  source?: TestSource
}

// How a test's values were interpreted on import (SPEC.md Section 4).
export interface TestSource {
  originalTimeUnit: string
  originalThrustUnit: string
  sampleRateHz?: number
  calibration?: { factor: number; offset: number }
  baselineOffset?: number
  flippedSign?: boolean
  pressureUnit?: string
  rowsDropped: number
}
