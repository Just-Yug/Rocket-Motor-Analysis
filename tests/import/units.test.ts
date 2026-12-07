import { describe, it, expect } from 'vitest'
import { PRESSURE_UNIT_PASCALS, THRUST_UNIT_NEWTONS, TIME_UNIT_SECONDS, unitHintFromLabel } from '../../src/import/core/units'

describe('unit factors', () => {
  it('convert to seconds, newtons and pascals', () => {
    expect(TIME_UNIT_SECONDS.ms).toBe(0.001)
    expect(TIME_UNIT_SECONDS.min).toBe(60)
    expect(THRUST_UNIT_NEWTONS.kN).toBe(1000)
    expect(THRUST_UNIT_NEWTONS.kgf).toBeCloseTo(9.80665, 9)
    expect(THRUST_UNIT_NEWTONS.lbf).toBeCloseTo(4.44822, 5)
    expect(THRUST_UNIT_NEWTONS.ozf).toBeCloseTo(0.278014, 5)
    expect(PRESSURE_UNIT_PASCALS.bar).toBe(100000)
    expect(PRESSURE_UNIT_PASCALS.psi).toBeCloseTo(6894.757, 2)
  })
})

describe('unitHintFromLabel', () => {
  it('reads units in brackets and after underscores', () => {
    expect(unitHintFromLabel('Time (ms)')).toEqual({ time: 'ms' })
    expect(unitHintFromLabel('timestamp_ms')).toEqual({ time: 'ms' })
    expect(unitHintFromLabel('thrust_lbf')).toEqual({ thrust: 'lbf' })
    expect(unitHintFromLabel('Schub (N)')).toEqual({ thrust: 'N' })
    expect(unitHintFromLabel('Force [kgf]')).toEqual({ thrust: 'kgf' })
    expect(unitHintFromLabel('Chamber pressure (psi)')).toEqual({ pressure: 'psi' })
    expect(unitHintFromLabel('Voltage (V)')).toEqual({ thrust: 'raw' })
    expect(unitHintFromLabel('Zeit (µs)')).toEqual({ time: 'us' })
  })

  it('ignores a bare word that is only a unit, such as a column called N', () => {
    expect(unitHintFromLabel('N')).toEqual({})
    expect(unitHintFromLabel('s')).toEqual({})
    expect(unitHintFromLabel('thrust')).toEqual({})
  })

  it('does not find units in unrelated labels', () => {
    expect(unitHintFromLabel('temp_casing_f')).toEqual({})
    expect(unitHintFromLabel('anomaly_code')).toEqual({})
    expect(unitHintFromLabel('constructor')).toEqual({})
  })
})
