import type { TimeMode } from './timeParse'
import type { PressureUnit, ThrustUnit } from './units'

/** Which column means what, and how to read it. */
export interface Mapping {
  /** null means there is no usable time column (time then comes from a sample rate). */
  timeCol: number | null
  timeMode: TimeMode
  sampleRateHz: number | null
  thrustCol: number | null
  thrustUnit: ThrustUnit
  /** Used only when thrustUnit is "raw": newtons = factor * value + offset. */
  calibration: { factor: number; offset: number }
  flipSign: boolean
  subtractBaseline: boolean
  pressureCol: number | null
  pressureUnit: PressureUnit
}

export const TIME_MODE_LABELS: Record<TimeMode, string> = {
  s: 'Seconds',
  ms: 'Milliseconds',
  us: 'Microseconds',
  min: 'Minutes',
  clock: 'Date and/or clock time',
  excelDays: 'Excel date/time number (days)',
  epochS: 'Unix time (seconds)',
  epochMs: 'Unix time (milliseconds)',
  rate: 'Sample rate (ignore time values)',
}

export function emptyMapping(): Mapping {
  return {
    timeCol: null,
    timeMode: 's',
    sampleRateHz: null,
    thrustCol: null,
    thrustUnit: 'N',
    calibration: { factor: 1, offset: 0 },
    flipSign: false,
    subtractBaseline: false,
    pressureCol: null,
    pressureUnit: 'bar',
  }
}
