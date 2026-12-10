import { makeDiagnostic } from '../../shared/errors'
import type { Diagnostic, DiagnosticCode } from '../../shared/errors'
import type { TestSource } from '../../types'
import { median } from './columnStats'
import type { Mapping } from './mapping'
import { parseTimeColumn } from './timeParse'
import type { TimeMode } from './timeParse'
import { PRESSURE_UNIT_PASCALS, THRUST_UNIT_NEWTONS } from './units'

/**
 * Applies a column mapping: reads time and thrust (and optional pressure) from the chosen
 * columns, converts them to seconds, newtons and pascals, and checks the result for
 * problems. Everything it notices is reported as a diagnostic.
 */

export interface SeriesReport {
  samples: number
  durationSeconds: number
  /** Typical samples per second, or null when it cannot be worked out. */
  sampleRateHz: number | null
  thrustMin: number
  thrustMax: number
  rowsDropped: number
}

export type BuildResult =
  | {
      ok: true
      time: number[]
      thrust: number[]
      pressure?: number[]
      source: TestSource
      report: SeriesReport
      diagnostics: Diagnostic[]
    }
  | { ok: false; diagnostics: Diagnostic[] }

type Params = Record<string, string | number>

const TIME_FORMAT_TEXT: Record<TimeMode, string> = {
  s: 'seconds',
  ms: 'milliseconds',
  us: 'microseconds',
  min: 'minutes',
  clock: 'a date or clock time',
  excelDays: 'Excel date/time numbers',
  epochS: 'Unix time in seconds',
  epochMs: 'Unix time in milliseconds',
  rate: 'a sample rate',
}

const TIME_MODE_ORIGINAL: Record<TimeMode, string> = {
  s: 's',
  ms: 'ms',
  us: 'µs',
  min: 'min',
  clock: 'clock timestamp',
  excelDays: 'Excel days',
  epochS: 'Unix s',
  epochMs: 'Unix ms',
  rate: 'sample rate',
}

function num(cell: string | undefined): number {
  if (cell === undefined) return NaN
  const t = cell.trim()
  if (t === '') return NaN
  const n = Number(t)
  return Number.isFinite(n) ? n : NaN
}

const fmt = (n: number, digits = 3) => String(Number(n.toFixed(digits)))

/**
 * Estimates the thrust reading while nothing is burning: the median of the samples
 * before thrust first rises above 5% of the way from its lowest to its highest value.
 * Returns null when the recording has no quiet start to measure.
 */
export function estimateBaseline(thrust: number[]): { value: number; samples: number } | null {
  let min = Infinity
  let max = -Infinity
  for (const v of thrust) {
    if (v < min) min = v
    if (v > max) max = v
  }
  const range = max - min
  if (!(range > 0)) return null
  const threshold = min + 0.05 * range
  let end = 0
  while (end < thrust.length && thrust[end] < threshold) end++
  if (end < 5) return null
  return { value: median(thrust.slice(0, end)), samples: end }
}

export function buildSeries(columns: string[][], mapping: Mapping): BuildResult {
  const diagnostics: Diagnostic[] = []
  const fail = (code: DiagnosticCode, params: Params = {}, location?: string): BuildResult => ({
    ok: false,
    diagnostics: [...diagnostics, makeDiagnostic(code, params, location ? { location } : {})],
  })

  const { thrustCol, timeCol, pressureCol } = mapping
  const rateMode = mapping.timeMode === 'rate'

  if (thrustCol === null || columns[thrustCol] === undefined) return fail('MAP_NO_SELECTION')
  if (!rateMode) {
    if (timeCol === null || columns[timeCol] === undefined) return fail('MAP_NO_SELECTION')
    if (timeCol === thrustCol) return fail('MAP_SAME_SOURCE', { kind: 'column' })
  }

  const thrustCells = columns[thrustCol]
  const timeCells = !rateMode && timeCol !== null ? columns[timeCol] : []
  const pressureCells = pressureCol !== null ? (columns[pressureCol] ?? null) : null
  const n = rateMode ? thrustCells.length : Math.max(thrustCells.length, timeCells.length)

  // ---- time
  let times: number[]
  let rollovers = 0
  if (rateMode) {
    const rate = mapping.sampleRateHz
    if (rate === null || !Number.isFinite(rate) || rate <= 0) return fail('MAP_NEEDS_RATE')
    times = new Array(n)
    for (let i = 0; i < n; i++) times[i] = i / rate
  } else {
    const parsed = parseTimeColumn(timeCells, mapping.timeMode as Exclude<TimeMode, 'rate'>)
    times = parsed.seconds
    rollovers = parsed.rollovers
  }

  // ---- read rows, keeping only those where time and thrust are both readable
  let t: number[] = []
  let f: number[] = []
  let p: number[] | null = pressureCells ? [] : null
  let timeBad = 0
  let thrustBad = 0
  let pressureBad = 0
  const timeExamples: string[] = []
  const thrustExamples: string[] = []
  const remember = (list: string[], raw: string | undefined) => {
    const s = (raw ?? '').trim()
    if (s !== '' && list.length < 3 && !list.includes(s)) list.push(s)
  }

  for (let i = 0; i < n; i++) {
    const tv = i < times.length ? times[i] : NaN
    const fv = num(thrustCells[i])
    const timeOk = Number.isFinite(tv)
    const thrustOk = Number.isFinite(fv)
    if (!timeOk) {
      timeBad++
      remember(timeExamples, timeCells[i])
    }
    if (!thrustOk) {
      thrustBad++
      remember(thrustExamples, thrustCells[i])
    }
    if (!timeOk || !thrustOk) continue
    t.push(tv)
    f.push(fv)
    if (p && pressureCells) {
      const pv = num(pressureCells[i])
      if (!Number.isFinite(pv)) pressureBad++
      p.push(pv)
    }
  }

  const quote = (list: string[]) => (list.length > 0 ? list.map((s) => `“${s}”`).join(', ') : '(empty cells)')
  if (!rateMode && n - timeBad < 2) {
    return fail('MAP_TIME_UNREADABLE', {
      bad: timeBad,
      total: n,
      format: TIME_FORMAT_TEXT[mapping.timeMode],
      examples: quote(timeExamples),
    })
  }
  if (n - thrustBad < 2) {
    return fail('MAP_THRUST_UNREADABLE', { bad: thrustBad, total: n, examples: quote(thrustExamples) })
  }
  if (t.length < 2) return fail('MAP_NO_NUMERIC_DATA')

  const rowsDropped = n - t.length
  if (rowsDropped > 0) {
    diagnostics.push(
      makeDiagnostic('MAP_ROWS_DROPPED', { count: rowsDropped, total: n, timeBad, thrustBad }),
    )
  }

  // ---- keep time in order
  let descents = 0
  let firstDescent = -1
  for (let i = 1; i < t.length; i++) {
    if (t[i] < t[i - 1]) {
      descents++
      if (firstDescent < 0) firstDescent = i
    }
  }
  if (descents > 0) {
    if (descents > Math.max(1, Math.floor(t.length * 0.05))) {
      return fail('MAP_TIME_NOT_MONOTONIC', { count: descents, row: firstDescent + 1 })
    }
    const order = Array.from({ length: t.length }, (_, i) => i).sort((a, b) => t[a] - t[b] || a - b)
    const sortedT = order.map((i) => t[i])
    const sortedF = order.map((i) => f[i])
    const sortedP = p ? order.map((i) => (p as number[])[i]) : null
    t = sortedT
    f = sortedF
    p = sortedP
    diagnostics.push(makeDiagnostic('TIME_SORTED', { count: descents }))
  }

  if (t[t.length - 1] === t[0]) return fail('MAP_TIME_CONSTANT')

  let duplicates = 0
  for (let i = 1; i < t.length; i++) if (t[i] === t[i - 1]) duplicates++
  if (duplicates > 0) diagnostics.push(makeDiagnostic('TIME_DUPLICATES', { count: duplicates }))

  // ---- start time at zero
  const startedAt = t[0]
  if (startedAt !== 0) {
    for (let i = 0; i < t.length; i++) t[i] -= startedAt
    if (Math.abs(startedAt) > 1e-9) {
      diagnostics.push(makeDiagnostic('TIME_SHIFTED', { start: fmt(startedAt) }))
    }
  }
  if (rollovers > 0) diagnostics.push(makeDiagnostic('TIME_ROLLOVER', { count: rollovers }))

  // ---- sampling
  const stride = Math.max(1, Math.floor(t.length / 5000))
  const steps: number[] = []
  for (let i = 1; i < t.length; i += stride) {
    const d = t[i] - t[i - 1]
    if (d > 0) steps.push(d)
  }
  const medianDt = median(steps)
  const rate = medianDt > 0 ? 1 / medianDt : null
  const duration = t[t.length - 1]

  if (medianDt > 0) {
    let gaps = 0
    let largest = 0
    let largestAt = 0
    for (let i = 1; i < t.length; i++) {
      const d = t[i] - t[i - 1]
      if (d > medianDt * 10) {
        gaps++
        if (d > largest) {
          largest = d
          largestAt = t[i - 1]
        }
      }
    }
    if (gaps > 0) {
      diagnostics.push(
        makeDiagnostic('TIME_GAPS', { count: gaps, largest: fmt(largest), at: fmt(largestAt) }),
      )
    }
  }

  if (rateMode) {
    diagnostics.push(makeDiagnostic('TIME_FROM_RATE', { rate: fmt(mapping.sampleRateHz as number, 3) }))
  } else {
    let reason: string | null = null
    if (duration > 3600) reason = `a recording that lasts ${fmt(duration / 3600, 2)} hours`
    else if (mapping.timeMode === 's' && medianDt >= 1) reason = `an average step of ${fmt(medianDt)} s between samples`
    else if (duration < 0.1) reason = `a recording of only ${fmt(duration * 1000, 1)} ms`
    if (reason) diagnostics.push(makeDiagnostic('TIME_UNIT_SUSPECT', { reason }))
  }
  if (rate !== null && rate < 5) diagnostics.push(makeDiagnostic('LOW_SAMPLE_RATE', { rate: fmt(rate, 2) }))

  // ---- thrust
  const unit = mapping.thrustUnit
  let scale = 1
  let offset = 0
  if (unit === 'raw') {
    const { factor, offset: off } = mapping.calibration
    if (!Number.isFinite(factor) || factor === 0 || !Number.isFinite(off)) return fail('CALIBRATION_INVALID')
    scale = factor
    offset = off
  } else {
    scale = THRUST_UNIT_NEWTONS[unit]
  }
  const sign = mapping.flipSign ? -1 : 1
  let min = Infinity
  let max = -Infinity
  for (let i = 0; i < f.length; i++) {
    const v = sign * (scale * f[i] + offset)
    f[i] = v
    if (v < min) min = v
    if (v > max) max = v
  }
  const range = max - min
  if (!(range > 0)) return fail('THRUST_FLAT')

  const baseline = estimateBaseline(f)
  let baselineOffset: number | undefined
  if (mapping.subtractBaseline) {
    if (baseline) {
      for (let i = 0; i < f.length; i++) f[i] -= baseline.value
      min -= baseline.value
      max -= baseline.value
      baselineOffset = baseline.value
    } else {
      diagnostics.push(makeDiagnostic('THRUST_BASELINE_UNKNOWN'))
    }
  } else if (baseline && Math.abs(baseline.value) > 0.02 * range) {
    diagnostics.push(
      makeDiagnostic('THRUST_BASELINE_OFFSET', {
        value: fmt(baseline.value, 3),
        percent: Math.round((Math.abs(baseline.value) / range) * 100),
      }),
    )
  }

  if (max <= 0) diagnostics.push(makeDiagnostic('THRUST_NEGATIVE', { detail: 'All thrust values are zero or below' }))
  else if (-min > 2 * max) diagnostics.push(makeDiagnostic('THRUST_NEGATIVE', { detail: 'Most of the thrust is negative' }))

  if (max > 2e5 || max < 0.05) diagnostics.push(makeDiagnostic('THRUST_IMPLAUSIBLE', { peak: fmt(max, 4) }))

  // ---- pressure
  let pressure: number[] | undefined
  if (p && pressureCol !== null) {
    const factor = PRESSURE_UNIT_PASCALS[mapping.pressureUnit]
    pressure = p.map((v) => v * factor)
    if (pressureBad > 0) diagnostics.push(makeDiagnostic('MAP_PRESSURE_UNREADABLE', { count: pressureBad }))
  }

  const source: TestSource = {
    originalTimeUnit: TIME_MODE_ORIGINAL[mapping.timeMode],
    originalThrustUnit: unit,
    rowsDropped,
  }
  if (rateMode) source.sampleRateHz = mapping.sampleRateHz as number
  if (unit === 'raw') source.calibration = { factor: scale, offset }
  if (baselineOffset !== undefined) source.baselineOffset = baselineOffset
  if (mapping.flipSign) source.flippedSign = true
  if (pressure) source.pressureUnit = mapping.pressureUnit

  return {
    ok: true,
    time: t,
    thrust: f,
    pressure,
    source,
    report: {
      samples: t.length,
      durationSeconds: duration,
      sampleRateHz: rate,
      thrustMin: min,
      thrustMax: max,
      rowsDropped,
    },
    diagnostics,
  }
}
