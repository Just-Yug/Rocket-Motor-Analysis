/**
 * Units for time, thrust and pressure, with the factors that convert them to the units
 * the rest of the app works in (seconds, newtons, pascals), and a reader for unit hints
 * written in column headers such as "thrust_lbf" or "Time (ms)".
 */

export type TimeUnit = 's' | 'ms' | 'us' | 'min'
export type PhysicalThrustUnit = 'N' | 'kN' | 'mN' | 'gf' | 'kgf' | 'lbf' | 'ozf'
/** "raw" is an uncalibrated sensor value (volts, ADC counts) converted with a factor and offset. */
export type ThrustUnit = PhysicalThrustUnit | 'raw'
export type PressureUnit = 'Pa' | 'kPa' | 'MPa' | 'bar' | 'psi' | 'atm'

export const TIME_UNIT_SECONDS: Record<TimeUnit, number> = { s: 1, ms: 1e-3, us: 1e-6, min: 60 }

export const THRUST_UNIT_NEWTONS: Record<PhysicalThrustUnit, number> = {
  N: 1,
  kN: 1000,
  mN: 0.001,
  gf: 0.00980665,
  kgf: 9.80665,
  lbf: 4.4482216152605,
  ozf: 0.27801385095378,
}

export const PRESSURE_UNIT_PASCALS: Record<PressureUnit, number> = {
  Pa: 1,
  kPa: 1e3,
  MPa: 1e6,
  bar: 1e5,
  psi: 6894.757293168,
  atm: 101325,
}

export const THRUST_UNIT_LABELS: Record<ThrustUnit, string> = {
  N: 'N (newtons)',
  kN: 'kN (kilonewtons)',
  mN: 'mN (millinewtons)',
  gf: 'gf (gram-force)',
  kgf: 'kgf (kilogram-force)',
  lbf: 'lbf (pound-force)',
  ozf: 'ozf (ounce-force)',
  raw: 'Raw value (set a calibration)',
}

export const PRESSURE_UNIT_LABELS: Record<PressureUnit, string> = {
  Pa: 'Pa',
  kPa: 'kPa',
  MPa: 'MPa',
  bar: 'bar',
  psi: 'psi',
  atm: 'atm',
}

export interface UnitHint {
  time?: TimeUnit
  thrust?: ThrustUnit
  pressure?: PressureUnit
}

const TIME_ALIASES = new Map<string, TimeUnit>([
  ['s', 's'], ['sec', 's'], ['secs', 's'], ['second', 's'], ['seconds', 's'],
  ['ms', 'ms'], ['msec', 'ms'], ['millis', 'ms'], ['milli', 'ms'], ['millisecond', 'ms'], ['milliseconds', 'ms'],
  ['us', 'us'], ['usec', 'us'], ['micros', 'us'], ['microsecond', 'us'], ['microseconds', 'us'], ['µs', 'us'], ['μs', 'us'],
  ['min', 'min'], ['mins', 'min'], ['minute', 'min'], ['minutes', 'min'],
])

const THRUST_ALIASES = new Map<string, ThrustUnit>([
  ['n', 'N'], ['newton', 'N'], ['newtons', 'N'],
  ['kn', 'kN'], ['mn', 'mN'],
  ['gf', 'gf'], ['g', 'gf'], ['gram', 'gf'], ['grams', 'gf'],
  ['kgf', 'kgf'], ['kg', 'kgf'],
  ['lbf', 'lbf'], ['lb', 'lbf'], ['lbs', 'lbf'], ['pound', 'lbf'], ['pounds', 'lbf'],
  ['ozf', 'ozf'], ['oz', 'ozf'],
  ['raw', 'raw'], ['count', 'raw'], ['counts', 'raw'], ['adc', 'raw'], ['v', 'raw'], ['mv', 'raw'], ['volt', 'raw'], ['volts', 'raw'],
])

const PRESSURE_ALIASES = new Map<string, PressureUnit>([
  ['pa', 'Pa'], ['kpa', 'kPa'], ['mpa', 'MPa'], ['bar', 'bar'], ['psi', 'psi'], ['atm', 'atm'],
])

/**
 * Reads a unit from the end of a column label. A bare word such as "n" or "s" counts only
 * when it is part of a longer label or in brackets, so a column simply called "N" (a
 * sample number) is not mistaken for newtons.
 */
export function unitHintFromLabel(label: string): UnitHint {
  const tokens = label.toLowerCase().match(/[a-zµμ°%]+/g) ?? []
  const bracketed = /[([]/.test(label)
  if (tokens.length < 2 && !bracketed) return {}
  const hint: UnitHint = {}
  for (let i = tokens.length - 1; i >= 0; i--) {
    const t = tokens[i]
    if (hint.time === undefined && TIME_ALIASES.has(t)) hint.time = TIME_ALIASES.get(t)
    if (hint.thrust === undefined && THRUST_ALIASES.has(t)) hint.thrust = THRUST_ALIASES.get(t)
    if (hint.pressure === undefined && PRESSURE_ALIASES.has(t)) hint.pressure = PRESSURE_ALIASES.get(t)
  }
  return hint
}
