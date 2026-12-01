/**
 * Splits text into rows of cells. Understands quoted values (including delimiters and
 * line breaks inside quotes, and "" as an escaped quote) and any line-ending style.
 */

export type Delimiter = ',' | ';' | '\t' | '|' | ' '

export interface TokenizeResult {
  rows: string[][]
  /** Line number where a quoted value was opened but never closed, or null. */
  unclosedQuoteLine: number | null
}

const LINE_BREAK = /\r\n|\n|\r/

function stripQuotes(s: string): string {
  return s.length >= 2 && s.startsWith('"') && s.endsWith('"') ? s.slice(1, -1) : s
}

/**
 * @param delimiter ' ' means "runs of whitespace"; null means a single column.
 */
export function tokenize(text: string, delimiter: Delimiter | null): TokenizeResult {
  const rows: string[][] = []

  if (delimiter === null) {
    for (const line of text.split(LINE_BREAK)) {
      const t = line.trim()
      if (t !== '') rows.push([stripQuotes(t)])
    }
    return { rows, unclosedQuoteLine: null }
  }

  if (delimiter === ' ') {
    for (const line of text.split(LINE_BREAK)) {
      const t = line.trim()
      if (t !== '') rows.push(t.split(/\s+/))
    }
    return { rows, unclosedQuoteLine: null }
  }

  // Fast path: no quotes anywhere, so a plain split is enough.
  if (text.indexOf('"') === -1) {
    for (const line of text.split(LINE_BREAK)) {
      if (line.trim() === '') continue
      rows.push(line.split(delimiter).map((c) => c.trim()))
    }
    return { rows, unclosedQuoteLine: null }
  }

  return tokenizeQuoted(text, delimiter)
}

function tokenizeQuoted(text: string, delimiter: string): TokenizeResult {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let inQuotes = false
  let cellWasQuoted = false
  let line = 1
  let quoteOpenLine = 0

  const pushCell = () => {
    row.push(cellWasQuoted ? cell : cell.trim())
    cell = ''
    cellWasQuoted = false
  }
  const pushRow = () => {
    pushCell()
    if (!(row.length === 1 && row[0] === '')) rows.push(row)
    row = []
  }

  const n = text.length
  let i = 0
  while (i < n) {
    const ch = text[i]
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"'
          i += 2
          continue
        }
        inQuotes = false
        i++
        continue
      }
      if (ch === '\n') line++
      cell += ch
      i++
      continue
    }
    if (ch === '"' && !cellWasQuoted && cell.trim() === '') {
      inQuotes = true
      cellWasQuoted = true
      cell = ''
      quoteOpenLine = line
      i++
      continue
    }
    if (ch === delimiter) {
      pushCell()
      i++
      continue
    }
    if (ch === '\r') {
      if (text[i + 1] === '\n') i++
      pushRow()
      line++
      i++
      continue
    }
    if (ch === '\n') {
      pushRow()
      line++
      i++
      continue
    }
    cell += ch
    i++
  }

  if (inQuotes) {
    pushRow()
    return { rows, unclosedQuoteLine: quoteOpenLine }
  }
  if (cell !== '' || row.length > 0 || cellWasQuoted) pushRow()
  return { rows, unclosedQuoteLine: null }
}
