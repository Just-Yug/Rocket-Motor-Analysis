import { makeDiagnostic } from '../../shared/errors'
import type { Diagnostic } from '../../shared/errors'
import type { ColumnProfile } from './columnStats'
import { emptyMapping } from './mapping'
import type { Mapping } from './mapping'
import type { TimeMode } from './timeParse'
import { unitHintFromLabel } from './units'

/**
 * Proposes which column is time, which is thrust (and pressure), and how to read them,
 * from the column names and from what the numbers look like. Anything that is a guess is
 * flagged, so the wizard can say so.
 */

export interface Suggestion {
  mapping: Mapping
  assumed: {
    /** Reason text when the time format was guessed from the numbers, else null. */
    timeMode: string | null
    thrustUnit: boolean
    pressureUnit: boolean
  }
}

const TIME_TOKENS = new Set(['time', 'timestamp', 'datetime', 'date', 'zeit', 'tiempo', 'temps', 'tempo', 'elapsed', 'seconds', 'secs', 'sec', 'millis', 'ts', 't'])
const THRUST_TOKENS = new Set(['thrust', 'force', 'load', 'schub', 'kraft', 'empuje', 'fuerza', 'poussee', 'poussée', 'spinta', 'forza', 'newton', 'newtons'])
const PRESSURE_TOKENS = new Set(['pressure', 'press', 'druck', 'pression', 'presion', 'chamber'])
const OTHER_TOKENS = new Set(['temp', 'temperature', 'temperatur', 'mfr', 'flow', 'valve', 'vl', 'ton', 'anomaly', 'code'])

function tokens(label: string): string[] {
  return label.toLowerCase().split(/[^a-zµμ°%é]+/).filter(Boolean)
}
const has = (tk: string[], set: Set<string>) => tk.some((t) => set.has(t))

function timeScore(p: ColumnProfile): number {
  if (p.kind !== 'numeric' && p.kind !== 'timestamp') return -100
  const tk = tokens(p.header)
  let score = 0
  if (has(tk, TIME_TOKENS)) score += 5
  if (p.kind === 'timestamp') score += 4
  if (p.kind === 'numeric' && p.monotonic >= 0.98 && !p.indexLike && p.medianStep > 0) score += 3
  if (p.indexLike) score -= 1
  if (has(tk, THRUST_TOKENS)) score -= 4
  if (has(tk, OTHER_TOKENS)) score -= 3
  return score
}

function thrustScore(p: ColumnProfile): number {
  if (p.kind !== 'numeric') return -100
  const tk = tokens(p.header)
  let score = 0
  if (has(tk, THRUST_TOKENS)) score += 6
  if (unitHintFromLabel(p.header).thrust !== undefined) score += 2
  if (p.monotonic < 0.98) score += 1
  if (p.indexLike) score -= 3
  if (has(tk, TIME_TOKENS)) score -= 2
  if (has(tk, PRESSURE_TOKENS)) score -= 5
  if (has(tk, OTHER_TOKENS)) score -= 3
  return score
}

function best(profiles: ColumnProfile[], exclude: Set<number>, score: (p: ColumnProfile) => number, min: number): ColumnProfile | null {
  let winner: ColumnProfile | null = null
  let winnerScore = -Infinity
  for (const p of profiles) {
    if (exclude.has(p.index)) continue
    const s = score(p)
    if (s < min) continue
    const range = Number.isFinite(p.max - p.min) ? p.max - p.min : 0
    const winnerRange = winner && Number.isFinite(winner.max - winner.min) ? winner.max - winner.min : 0
    if (s > winnerScore || (s === winnerScore && range > winnerRange)) {
      winner = p
      winnerScore = s
    }
  }
  return winner
}

export function suggestTimeMode(p: ColumnProfile): { mode: TimeMode; assumed: string | null } {
  if (p.kind === 'timestamp') return { mode: 'clock', assumed: null }
  const hint = unitHintFromLabel(p.header).time
  if (hint) return { mode: hint, assumed: null }
  if (p.max > 1e12) return { mode: 'epochMs', assumed: 'the values look like Unix time in milliseconds' }
  if (p.min > 1e9 && p.max < 1e11) return { mode: 'epochS', assumed: 'the values look like Unix time in seconds' }
  if (p.min >= 25569 && p.max < 80000 && p.medianStep < 0.01) {
    return { mode: 'excelDays', assumed: 'the values look like Excel date/time numbers' }
  }
  if (p.min >= 0 && p.max <= 1.0000001 && p.medianStep > 0 && p.medianStep < 2e-5) {
    return { mode: 'excelDays', assumed: 'the values between 0 and 1 look like a fraction of a day (Excel time)' }
  }
  if (p.medianStep >= 1) {
    const step = Number(p.medianStep.toFixed(3))
    return p.medianStep <= 200
      ? { mode: 'ms', assumed: `the steps of about ${step} between samples look like milliseconds` }
      : { mode: 'us', assumed: `the steps of about ${step} between samples look like microseconds` }
  }
  return { mode: 's', assumed: null }
}

export function suggestMapping(headers: string[], profiles: ColumnProfile[]): Suggestion {
  const mapping = emptyMapping()
  const assumed: Suggestion['assumed'] = { timeMode: null, thrustUnit: false, pressureUnit: false }
  const used = new Set<number>()

  const time = best(profiles, used, timeScore, 3)
  if (time) {
    used.add(time.index)
    mapping.timeCol = time.index
    const m = suggestTimeMode(time)
    mapping.timeMode = m.mode
    assumed.timeMode = m.assumed
  } else {
    mapping.timeCol = null
    mapping.timeMode = 'rate'
  }

  const thrust = best(profiles, used, thrustScore, -2)
  if (thrust) {
    used.add(thrust.index)
    mapping.thrustCol = thrust.index
    const hint = unitHintFromLabel(headers[thrust.index] ?? '').thrust
    mapping.thrustUnit = hint ?? 'N'
    assumed.thrustUnit = hint === undefined
  }

  const pressure = best(
    profiles,
    used,
    (p) => (p.kind === 'numeric' && has(tokens(p.header), PRESSURE_TOKENS) ? 5 : -100),
    1,
  )
  if (pressure) {
    mapping.pressureCol = pressure.index
    const hint = unitHintFromLabel(headers[pressure.index] ?? '').pressure
    mapping.pressureUnit = hint ?? 'bar'
    assumed.pressureUnit = hint === undefined
  }

  return { mapping, assumed }
}

/** Notices about guesses that are still in effect (the user has not changed them). */
export function assumptionNotices(mapping: Mapping, suggestion: Suggestion): Diagnostic[] {
  const notices: Diagnostic[] = []
  const s = suggestion.mapping
  if (suggestion.assumed.timeMode && mapping.timeCol === s.timeCol && mapping.timeMode === s.timeMode) {
    notices.push(makeDiagnostic('MAP_TIME_UNIT_ASSUMED', { reason: suggestion.assumed.timeMode }))
  }
  if (suggestion.assumed.thrustUnit && mapping.thrustCol === s.thrustCol && mapping.thrustUnit === s.thrustUnit) {
    notices.push(makeDiagnostic('MAP_THRUST_UNIT_ASSUMED'))
  }
  if (suggestion.assumed.pressureUnit && mapping.pressureCol === s.pressureCol && mapping.pressureUnit === s.pressureUnit) {
    notices.push(makeDiagnostic('MAP_PRESSURE_UNIT_ASSUMED'))
  }
  return notices
}
