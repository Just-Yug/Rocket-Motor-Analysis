/**
 * Central catalogue of every message the app shows about a problem with a file or an
 * action (SPEC.md Section 6, "Diagnostics & error display").
 *
 * - All user-facing wording lives here, not in the UI code.
 * - Code elsewhere raises a message with makeDiagnostic("CODE", { params }).
 * - Tests check message codes, never wording, so wording can be improved freely.
 *
 * Severities: "error" blocks the action, "warning" lets the user continue,
 * "notice" is information only.
 *
 * Later foundation slices add their own entries to this file.
 */

export type Severity = 'error' | 'warning' | 'notice'

export interface Diagnostic {
  code: DiagnosticCode
  severity: Severity
  title: string
  message: string
  /** What the user can try next. */
  hint?: string
  /** Where the problem is, when known, e.g. "row 14, column Time". */
  location?: string
  /** Technical detail for bug reports, shown behind a Details control. */
  details?: string
}

interface CatalogueEntry {
  severity: Severity
  title: string
  /** May contain {placeholders}, filled from the params passed to makeDiagnostic. */
  message: string
  hint?: string
}

// Identity helper: checks every entry's shape while keeping the exact key names,
// so DiagnosticCode below is a precise union rather than plain string.
function defineCatalogue<T extends Record<string, CatalogueEntry>>(entries: T): T {
  return entries
}

const CATALOGUE = defineCatalogue({
  // ---- Opening the file ----
  FILE_UNSUPPORTED_TYPE: {
    severity: 'error',
    title: 'File type not supported',
    message: '“{name}” is not a file type this app can import.',
    hint: 'Choose a .csv, .tsv, .txt, .dat, .log, .xlsx or .xls file.',
  },
  FILE_EMPTY: {
    severity: 'error',
    title: 'File is empty',
    message: '“{name}” contains no data.',
    hint: 'Check that the file saved correctly and is larger than 0 bytes.',
  },
  FILE_READ_FAILED: {
    severity: 'error',
    title: 'Could not read the file',
    message: 'The browser could not read “{name}”.',
    hint: 'The file may be open in another program or stored on a disconnected drive. Close other programs that use it, then try again.',
  },
  FILE_ENCRYPTED: {
    severity: 'error',
    title: 'Workbook is password-protected',
    message: '“{name}” is protected with a password, so its contents cannot be read.',
    hint: 'Remove the password in Excel, then import the file again.',
  },
  FILE_CORRUPT_WORKBOOK: {
    severity: 'error',
    title: 'Workbook could not be opened',
    message: '“{name}” is damaged or is not a valid Excel file.',
    hint: 'Open it in Excel and save it again as .xlsx, or export the data as .csv.',
  },
  FILE_PARSE_FAILED: {
    severity: 'error',
    title: 'File could not be parsed',
    message: 'The contents of “{name}” could not be read as a table.',
    hint: 'Check that the file is a valid CSV or Excel file, then try again.',
  },
  FILES_EXTRA_IGNORED: {
    severity: 'warning',
    title: 'Only one file imported',
    message: 'You selected {count} files. Only “{name}” was imported.',
    hint: 'Import the other files one at a time.',
  },
  FILE_DUPLICATE_NAME: {
    severity: 'warning',
    title: 'Duplicate file name',
    message: 'A test named “{name}” is already in the list. This import was added as a separate test.',
    hint: 'Remove one of them if the second import was a mistake.',
  },

  FILE_NOT_TEXT: {
    severity: 'error',
    title: 'File is not a text file',
    message: '“{name}” looks like binary data, not a text table.',
    hint: 'Export the data as .csv or text from the program that made it, then import that file.',
  },
  FILE_ENCODING_FALLBACK: {
    severity: 'notice',
    title: 'Text encoding guessed',
    message: '“{name}” is not valid UTF-8, so it was read as Windows-1252 (Western European text).',
    hint: 'If accented letters or symbols look wrong, save the file as UTF-8 and import it again.',
  },
  TEXT_UNCLOSED_QUOTE: {
    severity: 'error',
    title: 'Unclosed quotation mark',
    message: 'A quoted value in “{name}” never closes, so the rest of the file cannot be read as a table.',
    hint: 'Check the file near that line for a stray " character.',
  },
  TEXT_NO_TABLE: {
    severity: 'error',
    title: 'No table of numbers found',
    message: 'Could not find rows of numbers in “{name}”.',
    hint: 'Check that the file contains the test data. If it uses an unusual layout, save it as .csv from the program that made it.',
  },
  TEXT_TOO_FEW_ROWS: {
    severity: 'error',
    title: 'Not enough data rows',
    message: 'The table in “{name}” has only {count} row(s) of data; at least 2 are needed.',
    hint: 'Check that the file is complete.',
  },
  TEXT_LINES_SKIPPED: {
    severity: 'notice',
    title: 'Non-data lines skipped',
    message: '{count} lines of comments, notes or metadata in “{name}” were left out.',
  },
  TEXT_DECIMAL_COMMA: {
    severity: 'notice',
    title: 'Decimal commas converted',
    message: 'Numbers in “{name}” use commas as the decimal mark and were converted to standard form.',
  },
  TEXT_HEADER_ASSUMED: {
    severity: 'notice',
    title: 'No column names found',
    message: '“{name}” has no header row, so its columns are called Column 1, Column 2 and so on.',
  },
  TEXT_LAYOUT_TRANSPOSED: {
    severity: 'notice',
    title: 'Rows turned into columns',
    message: '“{name}” stores each variable in a row, so it was turned on its side to give one column per variable.',
  },
  TEXT_MULTIPLE_BLOCKS: {
    severity: 'warning',
    title: 'More than one data block',
    message: 'Found {count} separate blocks of numbers in “{name}”. The longest one ({rows} rows) is used.',
    hint: 'If you need a different block, split the file and import the parts separately.',
  },
  TEXT_RAGGED_ROWS: {
    severity: 'warning',
    title: 'Rows have different lengths',
    message: '{count} rows in “{name}” have a different number of values than most rows.',
    hint: 'Missing or extra values can shift columns. Check the file if the plot looks wrong.',
  },

  // ---- Mapping columns ----
  MAP_NO_SELECTION: {
    severity: 'error',
    title: 'Choose both sources',
    message: 'A Time source and a Thrust source must both be selected.',
    hint: 'Pick one of each, then plot the test.',
  },
  MAP_SAME_SOURCE: {
    severity: 'error',
    title: 'Time and Thrust must differ',
    message: 'Time and Thrust are set to the same {kind}.',
    hint: 'Choose a different {kind} for one of them.',
  },
  MAP_NO_NUMERIC_DATA: {
    severity: 'error',
    title: 'Not enough numeric data',
    message: 'The selected Time or Thrust source has fewer than 2 readable numbers.',
    hint: 'Check that the right sources are selected. This version cannot read timestamps or values with units, such as “12 ms”.',
  },

  // ---- Trimming and burn detection ----
  TRIM_START_AFTER_END: {
    severity: 'error',
    title: 'Trim range is invalid',
    message: 'The trim start must be before the trim end.',
    hint: 'Move the start handle left or the end handle right.',
  },
  DETECT_NO_BURN: {
    severity: 'warning',
    title: 'No burn detected',
    message: '“{name}” never rises above the ignition threshold (5% of peak thrust), so it was added without a trim.',
    hint: 'Check the thrust column and its units. You can still trim the test manually.',
  },

  // ---- Application-level ----
  APP_UNEXPECTED: {
    severity: 'error',
    title: 'Something went wrong',
    message: 'An unexpected error stopped this action.',
    hint: 'Try again. If it keeps happening, copy the details below when you report it.',
  },
  APP_DATA_TOO_LARGE: {
    severity: 'error',
    title: 'File is too large to process',
    message: 'The browser ran out of working memory while processing this file.',
    hint: 'Cut the recording down to the burn plus a few seconds either side, then import it again.',
  },
})

export type DiagnosticCode = keyof typeof CATALOGUE

type Params = Record<string, string | number>

// Replaces {placeholders}. A placeholder with no matching param is left visible
// on purpose, so a missing param shows up in testing instead of being hidden.
function fill(template: string, params: Params): string {
  return template.replace(/\{(\w+)\}/g, (match: string, key: string) =>
    key in params ? String(params[key]) : match,
  )
}

export function makeDiagnostic(
  code: DiagnosticCode,
  params: Params = {},
  extra: { location?: string; details?: string } = {},
): Diagnostic {
  const entry: CatalogueEntry = CATALOGUE[code]
  return {
    code,
    severity: entry.severity,
    title: fill(entry.title, params),
    message: fill(entry.message, params),
    hint: entry.hint ? fill(entry.hint, params) : undefined,
    location: extra.location,
    details: extra.details,
  }
}

/**
 * Turns anything thrown into a Diagnostic. A RangeError (stack or array size limits)
 * always becomes "file too large"; everything else uses the fallback code.
 */
export function toDiagnostic(
  error: unknown,
  fallback: DiagnosticCode = 'APP_UNEXPECTED',
  params: Params = {},
): Diagnostic {
  const details =
    error instanceof Error ? (error.stack ?? `${error.name}: ${error.message}`) : String(error)
  const code: DiagnosticCode = error instanceof RangeError ? 'APP_DATA_TOO_LARGE' : fallback
  return makeDiagnostic(code, params, { details })
}

export function hasBlockingError(diagnostics: Diagnostic[]): boolean {
  return diagnostics.some((d) => d.severity === 'error')
}

export function listDiagnosticCodes(): DiagnosticCode[] {
  return Object.keys(CATALOGUE) as DiagnosticCode[]
}
