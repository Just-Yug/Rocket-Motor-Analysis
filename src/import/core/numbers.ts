/**
 * Number recognition for imported text tables (Foundation Slice 1).
 *
 * Real-world files write numbers in many ways: "1,234.5", "1.234,5", "0,01" (decimal
 * comma), "1 234,5", "5.2 N", with a Unicode minus sign, and so on. These helpers
 * recognise those forms and convert them to plain "1234.5" text so the rest of the app
 * can keep using Number(). Text that is not a number (dates, labels, "nan") is never
 * touched.
 */

export type Decimal = '.' | ','

const MINUS = /[\u2212\u2012\u2013]/g // Unicode minus, figure dash, en dash
const SPACES = /[\u00A0\u202F\u2009]/g // no-break, narrow no-break and thin spaces
const NEEDS_CLEANING = /[\u2212\u2012\u2013\u00A0\u202F\u2009]/

const DOT_PLAIN = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/
const COMMA_PLAIN = /^[+-]?(?:\d+(?:,\d*)?|,\d+)(?:[eE][+-]?\d+)?$/
const THOUSANDS_COMMA = /^[+-]?[1-9]\d{0,2}(?:,\d{3})+(?:\.\d+)?$/
const THOUSANDS_DOT = /^[+-]?[1-9]\d{0,2}(?:\.\d{3})+(?:,\d+)?$/
const THOUSANDS_SPACE_DOT = /^[+-]?[1-9]\d{0,2}(?: \d{3})+(?:\.\d+)?$/
const THOUSANDS_SPACE_COMMA = /^[+-]?[1-9]\d{0,2}(?: \d{3})+(?:,\d+)?$/
// A number followed by a short unit such as "5.2 N", "12ms" or "0.5 kgf".
const WITH_UNIT = /^([+-]?(?:\d+(?:[.,]\d+)?|[.,]\d+))\s*([A-Za-zµμ°%][A-Za-zµμ°%/²³^0-9]{0,7})$/
const NOT_UNITS = new Set(['am', 'pm'])

export interface NormalizedNumber {
  /** The number in plain form, e.g. "1234.5". */
  text: string
  /** A unit written right after the number, e.g. "N" in "5.2 N". */
  unit?: string
}

function core(t: string, decimal: Decimal): string | null {
  if (decimal === '.') {
    if (DOT_PLAIN.test(t)) return t
    if (THOUSANDS_COMMA.test(t)) return t.replace(/,/g, '')
    if (THOUSANDS_SPACE_DOT.test(t)) return t.replace(/ /g, '')
    return null
  }
  // Decimal comma. "1.234" is read as one thousand two hundred thirty-four here, which is
  // what a file that uses decimal commas means by it.
  if (COMMA_PLAIN.test(t)) return t.replace(',', '.')
  if (THOUSANDS_DOT.test(t)) return t.replace(/\./g, '').replace(',', '.')
  if (THOUSANDS_SPACE_COMMA.test(t)) return t.replace(/ /g, '').replace(',', '.')
  if (DOT_PLAIN.test(t)) return t
  return null
}

/** Returns the number in plain form, or null when the text is not a number. */
export function normalizeNumber(raw: string, decimal: Decimal): NormalizedNumber | null {
  let s = raw.trim()
  if (s === '') return null
  if (decimal === '.' && DOT_PLAIN.test(s)) return { text: s } // fast path for ordinary data
  if (NEEDS_CLEANING.test(s)) s = s.replace(MINUS, '-').replace(SPACES, ' ')
  const plain = core(s, decimal)
  if (plain !== null) return { text: plain }
  const m = WITH_UNIT.exec(s)
  if (m && !NOT_UNITS.has(m[2].toLowerCase())) {
    const num = core(m[1], decimal)
    if (num !== null) return { text: num, unit: m[2] }
  }
  return null
}

export function isNumeric(raw: string, decimal: Decimal): boolean {
  return normalizeNumber(raw, decimal) !== null
}

const COMMA_DECIMAL = /^[+-]?\d+,\d+$/
const COMMA_THOUSANDS = /^[+-]?[1-9]\d{0,2}(?:,\d{3})+$/
const DOT_DECIMAL = /^[+-]?\d+\.\d+$/

/** Decides whether a set of cells uses "." or "," as the decimal mark. */
export function detectDecimal(cells: string[]): Decimal {
  let comma = 0
  let dot = 0
  for (const raw of cells) {
    const c = raw.trim().replace(MINUS, '-')
    if (COMMA_DECIMAL.test(c) && !COMMA_THOUSANDS.test(c)) comma++
    else if (DOT_DECIMAL.test(c) || (THOUSANDS_COMMA.test(c) && c.includes('.'))) dot++
  }
  return comma > dot ? ',' : '.'
}

/**
 * Converts every mostly-numeric column to plain number text, in place. A column counts
 * as numeric when at least 60% of its non-empty cells are numbers. Returns, per column,
 * the unit that was written after most of its numbers (or undefined).
 */
export function normalizeColumns(rows: string[][], decimal: Decimal): (string | undefined)[] {
  let width = 0
  for (const r of rows) if (r.length > width) width = r.length
  const units: (string | undefined)[] = []

  for (let j = 0; j < width; j++) {
    const converted: (string | null)[] = new Array(rows.length).fill(null)
    const unitCounts = new Map<string, number>()
    let nonEmpty = 0
    let numeric = 0
    for (let i = 0; i < rows.length; i++) {
      const cell = rows[i][j]
      if (cell === undefined || cell.trim() === '') continue
      nonEmpty++
      const n = normalizeNumber(cell, decimal)
      if (n) {
        numeric++
        converted[i] = n.text
        if (n.unit) unitCounts.set(n.unit, (unitCounts.get(n.unit) ?? 0) + 1)
      }
    }
    if (nonEmpty > 0 && numeric / nonEmpty >= 0.6) {
      for (let i = 0; i < rows.length; i++) {
        const text = converted[i]
        if (text !== null) rows[i][j] = text
      }
      let best: string | undefined
      let bestCount = 0
      for (const [unit, count] of unitCounts) {
        if (count > bestCount) {
          best = unit
          bestCount = count
        }
      }
      units[j] = best !== undefined && bestCount / numeric >= 0.6 ? best : undefined
    } else {
      units[j] = undefined
    }
  }
  return units
}
