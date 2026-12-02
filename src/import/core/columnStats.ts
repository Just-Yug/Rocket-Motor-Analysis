import { parseClockCell } from './timeParse'

/** A quick summary of one column, used to suggest what it contains. */
export type ColumnKind = 'numeric' | 'timestamp' | 'text' | 'empty'

export interface ColumnProfile {
  index: number
  header: string
  rows: number
  nonEmpty: number
  numeric: number
  kind: ColumnKind
  min: number
  max: number
  /** Share of neighbouring numeric pairs that do not go down (1 = always rising or flat). */
  monotonic: number
  /** Typical positive step between neighbouring numeric values. */
  medianStep: number
  allIntegers: boolean
  /** 0, 1, 2, 3… or 1, 2, 3…: a sample counter rather than a measurement. */
  indexLike: boolean
}

export function median(values: number[]): number {
  if (values.length === 0) return NaN
  const sorted = values.slice().sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}

export function profileColumn(index: number, header: string, cells: string[]): ColumnProfile {
  let nonEmpty = 0
  let numeric = 0
  let min = Infinity
  let max = -Infinity
  let allIntegers = true
  let previous = NaN
  let pairs = 0
  let nonDecreasing = 0
  let ones = 0
  const stride = Math.max(1, Math.floor(cells.length / 5000))
  const diffs: number[] = []
  const textSamples: string[] = []

  for (let i = 0; i < cells.length; i++) {
    const t = (cells[i] ?? '').trim()
    if (t === '') {
      previous = NaN
      continue
    }
    nonEmpty++
    const v = Number(t)
    if (!Number.isFinite(v)) {
      previous = NaN
      if (textSamples.length < 200) textSamples.push(t)
      continue
    }
    numeric++
    if (v < min) min = v
    if (v > max) max = v
    if (allIntegers && !Number.isInteger(v)) allIntegers = false
    if (!Number.isNaN(previous)) {
      pairs++
      if (v >= previous) nonDecreasing++
      const d = v - previous
      if (d === 1) ones++
      if (d > 0 && i % stride === 0) diffs.push(d)
    }
    previous = v
  }

  let kind: ColumnKind
  if (nonEmpty === 0) kind = 'empty'
  else if (numeric / nonEmpty >= 0.6) kind = 'numeric'
  else {
    const parsed = textSamples.filter((s) => parseClockCell(s) !== null).length
    kind = textSamples.length > 0 && parsed / textSamples.length >= 0.8 ? 'timestamp' : 'text'
  }

  const monotonic = pairs > 0 ? nonDecreasing / pairs : 0
  return {
    index,
    header,
    rows: cells.length,
    nonEmpty,
    numeric,
    kind,
    min: numeric > 0 ? min : NaN,
    max: numeric > 0 ? max : NaN,
    monotonic,
    medianStep: median(diffs),
    allIntegers: numeric > 0 && allIntegers,
    indexLike:
      kind === 'numeric' && allIntegers && pairs > 0 && ones / pairs >= 0.99 && (min === 0 || min === 1),
  }
}
