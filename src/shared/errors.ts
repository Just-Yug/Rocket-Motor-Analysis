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
    hint: 'Choose a .csv, .tsv, .txt, .dat, .log, .xlsx, .xls or .xlsm file.',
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
  FILE_TOO_LARGE: {
    severity: 'error',
    title: 'File is too large',
    message: '“{name}” is {size}, which is more than the {limit} this app can read.',
    hint: 'Export a smaller range of the data, or split the file into parts.',
  },
  FILE_LARGE_SLOW: {
    severity: 'warning',
    title: 'Large file',
    message: '“{name}” is {size}, so importing it takes a little while.',
    hint: 'You can cancel while it is being read. Cutting the recording down to the burn plus a few seconds either side makes everything faster.',
  },
  EXCEL_NO_SHEETS: {
    severity: 'error',
    title: 'Workbook has no sheets',
    message: '“{name}” does not contain any worksheets.',
    hint: 'Open it in Excel and check that it contains data, or export the data as .csv.',
  },
  EXCEL_SHEET_EMPTY: {
    severity: 'error',
    title: 'No table of numbers on this sheet',
    message: 'Could not find rows of numbers on the sheet “{sheet}” in “{name}”.',
    hint: 'Choose another sheet, or check that the sheet contains the test data.',
  },
  EXCEL_FORMULA_ERRORS: {
    severity: 'warning',
    title: 'Cells with errors were left blank',
    message: '{count} cell(s) on the sheet “{sheet}” show an Excel error (such as #DIV/0!) and were read as blank.',
    hint: 'Rows with blank values are dropped from the test. Fix the formulas in Excel if data is missing.',
  },
  EXCEL_SHEET_AUTOSELECTED: {
    severity: 'notice',
    title: 'Sheet chosen automatically',
    message: 'The sheet “{sheet}” in “{name}” has the most numbers, so it was opened.',
    hint: 'Use the Worksheet menu to pick a different sheet.',
  },
  EXCEL_HIDDEN_SHEETS_SKIPPED: {
    severity: 'notice',
    title: 'Hidden sheets ignored',
    message: '“{name}” has {count} hidden sheet(s) with data. They were not opened.',
    hint: 'Unhide a sheet in Excel if you need it, or pick it in the Worksheet menu.',
  },
  EXCEL_MERGED_HEADER: {
    severity: 'notice',
    title: 'Merged header cells filled',
    message: 'Merged cells in the first row of “{name}” were copied across the columns they cover.',
  },
  EXCEL_DATES_AS_SERIAL: {
    severity: 'notice',
    title: 'Dates and times read as numbers',
    message: 'Cells formatted as dates or times in “{name}” are read as Excel day numbers (one day = 1).',
    hint: 'If this is your time column, choose the “Excel date/time number (days)” time format.',
  },
  EXCEL_MACROS_IGNORED: {
    severity: 'notice',
    title: 'Macros are never run',
    message: '“{name}” may contain macros. They are ignored; only the data is read.',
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
    hint: 'Check that the right sources are selected.',
  },

  MAP_TIME_UNREADABLE: {
    severity: 'error',
    title: 'Time values could not be read',
    message: 'Could not read {bad} of {total} values in the Time source as {format}.',
    hint: 'The first unreadable values are {examples}. Choose a different time format or source, or use a sample rate instead.',
  },
  MAP_THRUST_UNREADABLE: {
    severity: 'error',
    title: 'Thrust values could not be read',
    message: 'Could not read {bad} of {total} values in the Thrust source as numbers.',
    hint: 'The first unreadable values are {examples}. Check that the right column is selected.',
  },
  MAP_NEEDS_RATE: {
    severity: 'error',
    title: 'Enter a sample rate',
    message: 'Time is set to come from a sample rate, but no rate has been entered.',
    hint: 'Enter the number of samples per second, for example 100.',
  },
  MAP_TIME_CONSTANT: {
    severity: 'error',
    title: 'Time never changes',
    message: 'Every value in the Time source is the same, so there is no time axis.',
    hint: 'Choose another time source, or use a sample rate.',
  },
  MAP_TIME_NOT_MONOTONIC: {
    severity: 'error',
    title: 'Time goes backwards',
    message: 'Time goes backwards in {count} places (first near data row {row}).',
    hint: 'This usually means several runs were joined in one file, or the wrong column is the Time source. Choose another source or split the file.',
  },
  THRUST_FLAT: {
    severity: 'error',
    title: 'Thrust never changes',
    message: 'Every thrust value is the same, so there is nothing to plot.',
    hint: 'Check that the right column is the Thrust source and that the sensor was recording.',
  },
  CALIBRATION_INVALID: {
    severity: 'error',
    title: 'Calibration is not valid',
    message: 'The calibration needs a number for the factor that is not zero, and a number for the offset.',
    hint: 'Enter how many newtons one unit of the raw value is worth, and any offset in newtons.',
  },
  MAP_ROWS_DROPPED: {
    severity: 'warning',
    title: 'Some rows were skipped',
    message: '{count} of {total} rows were skipped because their Time or Thrust value could not be read ({timeBad} time, {thrustBad} thrust).',
    hint: 'Skipped rows are left out entirely, so time and thrust stay lined up.',
  },
  TIME_SORTED: {
    severity: 'warning',
    title: 'Time was out of order',
    message: 'Time went backwards in {count} places, so the rows were put in time order.',
    hint: 'Check the file if the plot looks wrong.',
  },
  TIME_GAPS: {
    severity: 'warning',
    title: 'Gaps in the recording',
    message: 'Found {count} gaps much longer than the usual spacing between samples. The longest is {largest} s, after {at} s.',
    hint: 'Data was probably lost during recording. Impulse over a gap is estimated by a straight line.',
  },
  TIME_UNIT_SUSPECT: {
    severity: 'warning',
    title: 'Check the time unit',
    message: 'The Time values give {reason}.',
    hint: 'If that does not match your test, change the time format.',
  },
  LOW_SAMPLE_RATE: {
    severity: 'warning',
    title: 'Low sample rate',
    message: 'The recording has only about {rate} samples per second.',
    hint: 'A short peak can be missed, which makes peak thrust and impulse less accurate.',
  },
  THRUST_NEGATIVE: {
    severity: 'warning',
    title: 'Thrust is negative',
    message: '{detail}.',
    hint: 'Load cells that measure compression often read negative. Tick “Flip sign” if so.',
  },
  THRUST_IMPLAUSIBLE: {
    severity: 'warning',
    title: 'Check the thrust unit',
    message: 'The peak thrust comes to {peak} N, which is unusual for a rocket motor.',
    hint: 'Check the thrust unit. A raw sensor value needs a calibration.',
  },
  THRUST_BASELINE_OFFSET: {
    severity: 'warning',
    title: 'Thrust does not start at zero',
    message: 'Before ignition the thrust reads about {value} N ({percent}% of the range).',
    hint: 'Tick “Subtract baseline” to zero the reading, or leave it if that offset is real.',
  },
  THRUST_BASELINE_UNKNOWN: {
    severity: 'warning',
    title: 'No baseline found',
    message: 'The recording starts too close to ignition to measure a baseline, so nothing was subtracted.',
  },
  MAP_PRESSURE_UNREADABLE: {
    severity: 'warning',
    title: 'Some pressure values unreadable',
    message: '{count} pressure values could not be read.',
    hint: 'They are stored as missing values.',
  },
  TIME_DUPLICATES: {
    severity: 'notice',
    title: 'Repeated timestamps',
    message: '{count} samples share a timestamp with the sample before them.',
  },
  TIME_SHIFTED: {
    severity: 'notice',
    title: 'Time shifted to start at 0',
    message: 'The recording started at {start} s in the file. Time is shown from 0 s.',
  },
  TIME_ROLLOVER: {
    severity: 'notice',
    title: 'Recording passed midnight',
    message: 'The clock times pass midnight {count} time(s); the following times were moved forward by a day.',
  },
  TIME_FROM_RATE: {
    severity: 'notice',
    title: 'Time made from the sample rate',
    message: 'Time was generated at {rate} samples per second, one sample after another.',
  },
  MAP_TIME_UNIT_ASSUMED: {
    severity: 'notice',
    title: 'Time format guessed',
    message: 'Time is read in this format because {reason}.',
    hint: 'Change the time format if that is wrong.',
  },
  MAP_THRUST_UNIT_ASSUMED: {
    severity: 'notice',
    title: 'Thrust assumed to be in newtons',
    message: 'The column name does not say which unit the thrust is in, so newtons are assumed.',
    hint: 'Change the thrust unit if your file uses another unit.',
  },
  MAP_PRESSURE_UNIT_ASSUMED: {
    severity: 'notice',
    title: 'Pressure assumed to be in bar',
    message: 'The column name does not say which unit the pressure is in, so bar is assumed.',
    hint: 'Change the pressure unit if needed.',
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
  DETECT_NO_DATA: {
    severity: 'error',
    title: 'No thrust data',
    message: '“{name}” has no usable thrust values to analyse.',
    hint: 'Check that the right column is the Thrust source and that the trim range is not empty.',
  },
  DETECT_FLAT: {
    severity: 'error',
    title: 'Thrust is flat',
    message: 'The thrust in “{name}” never changes, so no burn can be found.',
    hint: 'Check that the sensor was recording and that the right column is selected.',
  },
  DETECT_ONLY_SPIKES: {
    severity: 'error',
    title: 'Only short spikes found',
    message: 'The thrust in “{name}” rises above the ignition threshold only in short spikes, not in a sustained burn.',
    hint: 'Check the thrust column and its unit, or trim the test to the real burn.',
  },
  DETECT_BURN_TOO_SHORT: {
    severity: 'error',
    title: 'Burn is too short to measure',
    message: 'The burn in “{name}” has fewer than 2 samples.',
    hint: 'A recording with a higher sample rate is needed to measure it.',
  },
  DETECT_RECORDING_ENDS_IN_BURN: {
    severity: 'warning',
    title: 'Recording ends during the burn',
    message: '“{name}” is still above the ignition threshold at its last sample, so burn time and impulse are underestimated.',
    hint: 'Record a few seconds past burnout next time.',
  },
  DETECT_RECORDING_STARTS_IN_BURN: {
    severity: 'warning',
    title: 'Recording starts during the burn',
    message: 'The thrust in “{name}” is already above the ignition threshold at its first sample, so the start of the burn is missing.',
    hint: 'Start recording before ignition next time.',
  },
  DETECT_MULTIPLE_BURNS: {
    severity: 'notice',
    title: 'More than one burn found',
    message: '“{name}” contains {count} separate burns. Burn {index}, the largest, is analysed.',
    hint: 'Use Choose burn to analyse a different one.',
  },
  TRIM_MULTIPLE_BURNS: {
    severity: 'notice',
    title: 'More than one burn found',
    message: 'Found {count} separate burns in this recording.',
    hint: 'Pick the burn to analyse with the burn buttons, or drag the green lines.',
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
