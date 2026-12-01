import { isNumeric } from './numbers'
import type { Decimal } from './numbers'

/**
 * Finds the block of numeric data inside a tokenized file, plus the header (and units)
 * row above it. Everything else (metadata, notes, footers) is skipped.
 */
export interface LocatedTable {
  header: string[] | null
  units: string[] | null
  /** Data rows only. */
  rows: string[][]
  /** The usual number of cells per data row. */
  cols: number
  /** Rows above the table that were neither header nor units. */
  skippedBefore: number
  /** Rows after the table. */
  skippedAfter: number
  /** How many separate blocks of 3+ numeric rows the file contained. */
  blocks: number
  /** Data rows whose cell count differs from the usual. */
  ragged: number
}

interface Run {
  start: number
  end: number
  cols: number
}

// Tokens that identify a row as units ("s", "N", "(kgf)") rather than column names.
const UNIT_TOKENS = new Set([
  's', 'sec', 'ms', 'us', 'µs', 'μs', 'min',
  'n', 'kn', 'mn', 'lbf', 'kgf', 'gf', 'kg', 'oz', 'ozf',
  'v', 'mv', 'bar', 'pa', 'kpa', 'mpa', 'psi', 'atm',
  '°c', '°f', 'hz', 'khz', '%', 'ma', 'mm', 'n·s', 'ns', 'counts', 'adc',
])

function nonEmptyCount(row: string[]): number {
  let n = 0
  for (const c of row) if (c !== '') n++
  return n
}

function isUnitsRow(row: string[]): boolean {
  let total = 0
  let hits = 0
  for (const c of row) {
    if (c === '') continue
    total++
    const t = c.trim().replace(/^[[(]\s*|\s*[\])]$/g, '').toLowerCase()
    if (UNIT_TOKENS.has(t)) hits++
  }
  return total > 0 && hits / total >= 0.6
}

// Within a run of rows that each contain a number, the "usual" row length is the most
// common one. A run may not start or end on an oddly sized row (for example a lone
// sample-rate line above two-column data), so those are trimmed off.
function trimRun(all: string[][], start: number, end: number): Run | null {
  const counts = new Map<number, number>()
  for (let i = start; i <= end; i++) counts.set(all[i].length, (counts.get(all[i].length) ?? 0) + 1)
  let cols = 0
  let best = 0
  for (const [len, count] of counts) {
    if (count > best || (count === best && len > cols)) {
      cols = len
      best = count
    }
  }
  let s = start
  let e = end
  while (s <= e && all[s].length !== cols) s++
  while (e >= s && all[e].length !== cols) e--
  return s <= e ? { start: s, end: e, cols } : null
}

export function locateTable(all: string[][], decimal: Decimal): LocatedTable | null {
  const candidate: boolean[] = new Array(all.length)
  for (let i = 0; i < all.length; i++) {
    let hit = false
    for (const c of all[i]) {
      if (c !== '' && isNumeric(c, decimal)) {
        hit = true
        break
      }
    }
    candidate[i] = hit
  }

  let best: Run | null = null
  let blocks = 0
  let i = 0
  while (i < all.length) {
    if (!candidate[i]) {
      i++
      continue
    }
    let j = i
    while (j + 1 < all.length && candidate[j + 1]) j++
    const run = trimRun(all, i, j)
    if (run) {
      const len = run.end - run.start + 1
      if (len >= 3) blocks++
      if (!best || len > best.end - best.start + 1) best = run
    }
    i = j + 1
  }
  if (!best) return null

  const { start, end, cols } = best
  const isHeaderRow = (idx: number): boolean =>
    idx >= 0 &&
    !candidate[idx] &&
    nonEmptyCount(all[idx]) >= Math.max(1, Math.ceil(cols * 0.5)) &&
    (cols === 1 || nonEmptyCount(all[idx]) >= 2)

  let header: string[] | null = null
  let units: string[] | null = null
  let before = start
  const a = start - 1
  const b = start - 2
  if (isHeaderRow(a)) {
    if (isUnitsRow(all[a]) && isHeaderRow(b)) {
      header = all[b]
      units = all[a]
      before = b
    } else {
      header = all[a]
      before = a
    }
  }

  let ragged = 0
  for (let k = start; k <= end; k++) if (all[k].length !== cols) ragged++

  return {
    header,
    units,
    rows: all.slice(start, end + 1),
    cols,
    skippedBefore: before,
    skippedAfter: all.length - 1 - end,
    blocks: Math.max(blocks, 1),
    ragged,
  }
}
