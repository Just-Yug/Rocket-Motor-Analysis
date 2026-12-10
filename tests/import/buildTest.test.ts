import { describe, it, expect } from 'vitest'
import { buildSeries, estimateBaseline } from '../../src/import/core/buildTest'
import { emptyMapping } from '../../src/import/core/mapping'
import type { Mapping } from '../../src/import/core/mapping'
import { computeMetrics } from '../../src/utils'

const codes = (r: { diagnostics: { code: string }[] }) => r.diagnostics.map((d) => d.code)

/** 5 s at 100 Hz, 8 N from 1 to 3 s. Returns [time column, thrust column]. */
function burn(): string[][] {
  const t: string[] = []
  const f: string[] = []
  for (let i = 0; i <= 500; i++) {
    t.push(String(i / 100))
    f.push(i >= 100 && i < 300 ? '8' : '0')
  }
  return [t, f]
}

/** HH:MM:SS.ss from centiseconds, using integer arithmetic only. */
function clock(cs: number): string {
  const p = (n: number, w = 2) => String(n).padStart(w, '0')
  const total = Math.floor(cs / 100)
  return `${p(Math.floor(total / 3600) % 24)}:${p(Math.floor(total / 60) % 60)}:${p(total % 60)}.${p(cs % 100)}`
}

const map = (over: Partial<Mapping> = {}): Mapping => ({ ...emptyMapping(), timeCol: 0, thrustCol: 1, ...over })

function ok(cols: string[][], m: Mapping) {
  const r = buildSeries(cols, m)
  if (!r.ok) throw new Error('expected ok, got ' + codes(r).join())
  return r
}

describe('buildSeries: time units', () => {
  it('reads clean seconds with no diagnostics', () => {
    const r = ok(burn(), map())
    expect(r.diagnostics).toEqual([])
    expect(r.time.length).toBe(501)
    expect(r.report.durationSeconds).toBeCloseTo(5, 9)
    expect(r.report.sampleRateHz).toBeCloseTo(100, 6)
  })

  it('converts ms, µs and minutes', () => {
    const [t, f] = burn()
    const ms = ok([t.map((x) => String(Number(x) * 1000)), f], map({ timeMode: 'ms' }))
    expect(ms.time[500]).toBeCloseTo(5, 6)
    const us = ok([t.map((x) => String(Number(x) * 1e6)), f], map({ timeMode: 'us' }))
    expect(us.time[500]).toBeCloseTo(5, 6)
    const min = ok([t.map((x) => String(Number(x) / 60)), f], map({ timeMode: 'min' }))
    expect(min.time[500]).toBeCloseTo(5, 6)
  })

  it('shifts the first time to zero and says so', () => {
    const [t, f] = burn()
    const r = ok([t.map((x) => String(Number(x) + 10)), f], map())
    expect(r.time[0]).toBe(0)
    expect(r.time[500]).toBeCloseTo(5, 9)
    expect(codes(r)).toContain('TIME_SHIFTED')
  })

  it('reads Unix and Excel times', () => {
    const [t, f] = burn()
    const epoch = ok([t.map((x) => String(1629619200 + Number(x))), f], map({ timeMode: 'epochS' }))
    expect(epoch.time[500]).toBeCloseTo(5, 3)
    const epochMs = ok([t.map((x) => String(1629619200000 + Number(x) * 1000)), f], map({ timeMode: 'epochMs' }))
    expect(epochMs.time[500]).toBeCloseTo(5, 3)
    const excel = ok([t.map((x) => String(44400 + Number(x) / 86400)), f], map({ timeMode: 'excelDays' }))
    expect(excel.time[500]).toBeCloseTo(5, 3)
  })

  it('reads clock timestamps (time of day, date + time, mm:ss.fff)', () => {
    const [, f] = burn()
    const cs = Array.from({ length: 501 }, (_, i) => i)
    const tod = ok([cs.map((i) => clock(8 * 360000 + i)), f], map({ timeMode: 'clock' }))
    expect(tod.time[500]).toBeCloseTo(5, 6)
    const dt = ok([cs.map((i) => `2021-08-22 ${clock(8 * 360000 + i)}`), f], map({ timeMode: 'clock' }))
    expect(dt.time[500]).toBeCloseTo(5, 6)
    const ms = ok([cs.map((i) => `00:${String(Math.floor(i / 100)).padStart(2, '0')}.${String(i % 100).padStart(2, '0')}`), f], map({ timeMode: 'clock' }))
    expect(ms.time[500]).toBeCloseTo(5, 6)
  })

  it('reads a time that comes before the date, and AM/PM', () => {
    const [, f] = burn()
    const cs = Array.from({ length: 501 }, (_, i) => i)
    const r = ok([cs.map((i) => `${clock(8 * 360000 + i)} 22/08/2021`), f], map({ timeMode: 'clock' }))
    expect(r.time[500]).toBeCloseTo(5, 6)
    const pm = ok([cs.map((i) => `1:00:${String(Math.floor(i / 100)).padStart(2, '0')} PM`), f], map({ timeMode: 'clock' }))
    expect(pm.time[500]).toBeCloseTo(5, 6)
  })

  it('handles midnight rollover', () => {
    const f = ['0', '0', '5', '5', '0', '0']
    const t = [0, 1, 2, 3, 4, 5].map((i) => clock(86400 * 100 - 200 + i * 100))
    const r = ok([t, f], map({ timeMode: 'clock' }))
    expect(r.time[5]).toBeCloseTo(5, 6)
    expect(codes(r)).toContain('TIME_ROLLOVER')
  })
})

describe('buildSeries: rate mode', () => {
  it('builds time from a sample rate', () => {
    const [, f] = burn()
    const r = ok([f], map({ timeCol: null, thrustCol: 0, timeMode: 'rate', sampleRateHz: 100 }))
    expect(r.time[500]).toBeCloseTo(5, 9)
    expect(codes(r)).toContain('TIME_FROM_RATE')
    expect(r.source.sampleRateHz).toBe(100)
  })

  it('needs a positive rate', () => {
    const [, f] = burn()
    for (const rate of [null, 0, -5]) {
      const r = buildSeries([f], map({ timeCol: null, thrustCol: 0, timeMode: 'rate', sampleRateHz: rate }))
      expect(r.ok).toBe(false)
      expect(codes(r)).toContain('MAP_NEEDS_RATE')
    }
  })
})

describe('buildSeries: thrust units and calibration', () => {
  const factors: Array<[Mapping['thrustUnit'], number]> = [
    ['N', 1], ['kN', 1000], ['mN', 0.001], ['gf', 0.00980665], ['kgf', 9.80665], ['lbf', 4.4482216152605], ['ozf', 0.27801385095378],
  ]
  for (const [unit, k] of factors) {
    it(`converts ${unit} to newtons`, () => {
      const r = ok(burn(), map({ thrustUnit: unit }))
      expect(r.report.thrustMax).toBeCloseTo(8 * k, 6)
    })
  }

  it('applies a raw calibration', () => {
    const [t, f] = burn()
    const counts = f.map((v) => String(Number(v) * 1000 + 500))
    const r = ok([t, counts], map({ thrustUnit: 'raw', calibration: { factor: 0.001, offset: -0.5 } }))
    expect(r.report.thrustMin).toBeCloseTo(0, 9)
    expect(r.report.thrustMax).toBeCloseTo(8, 9)
    expect(r.source.calibration).toEqual({ factor: 0.001, offset: -0.5 })
  })

  it('rejects an invalid calibration', () => {
    for (const calibration of [{ factor: 0, offset: 0 }, { factor: NaN, offset: 0 }, { factor: 1, offset: Infinity }]) {
      const r = buildSeries(burn(), map({ thrustUnit: 'raw', calibration }))
      expect(r.ok).toBe(false)
      expect(codes(r)).toContain('CALIBRATION_INVALID')
    }
  })

  it('flips the sign', () => {
    const [t, f] = burn()
    const r = ok([t, f.map((v) => String(-Number(v)))], map({ flipSign: true }))
    expect(r.report.thrustMax).toBeCloseTo(8, 9)
    expect(r.source.flippedSign).toBe(true)
  })

  it('flags an implausible peak', () => {
    const [t, f] = burn()
    expect(codes(ok([t, f.map((v) => String(Number(v) * 1e5))], map()))).toContain('THRUST_IMPLAUSIBLE')
    expect(codes(ok([t, f.map((v) => String(Number(v) * 1e-3))], map()))).toContain('THRUST_IMPLAUSIBLE')
  })

  it('flags mostly negative thrust', () => {
    const [t, f] = burn()
    const r = ok([t, f.map((v) => String(-Number(v) - 0.1))], map())
    expect(codes(r)).toContain('THRUST_NEGATIVE')
  })

  it('rejects flat thrust', () => {
    const [t] = burn()
    const r = buildSeries([t, t.map(() => '3')], map())
    expect(r.ok).toBe(false)
    expect(codes(r)).toContain('THRUST_FLAT')
  })
})

describe('baseline', () => {
  const withOffset = (): string[][] => {
    const [t, f] = burn()
    return [t, f.map((v) => String(Number(v) + 1))]
  }

  it('estimateBaseline finds the quiet level', () => {
    const f = Array.from({ length: 501 }, (_, i) => (i >= 100 && i < 300 ? 9 : 1))
    expect(estimateBaseline(f)?.value).toBe(1)
    expect(estimateBaseline([5, 6, 7])).toBeNull()
    expect(estimateBaseline([2, 2, 2, 2, 2, 2])).toBeNull()
  })

  it('warns about an offset but leaves the data alone', () => {
    const r = ok(withOffset(), map())
    expect(codes(r)).toContain('THRUST_BASELINE_OFFSET')
    expect(r.report.thrustMin).toBeCloseTo(1, 9)
  })

  it('subtracts the baseline on request', () => {
    const r = ok(withOffset(), map({ subtractBaseline: true }))
    expect(codes(r)).not.toContain('THRUST_BASELINE_OFFSET')
    expect(r.report.thrustMin).toBeCloseTo(0, 9)
    expect(r.source.baselineOffset).toBeCloseTo(1, 9)
  })

  it('warns when the baseline cannot be measured', () => {
    const t = ['0', '0.01', '0.02', '0.03']
    const r = ok([t, ['5', '6', '7', '8']], map({ subtractBaseline: true }))
    expect(codes(r)).toContain('THRUST_BASELINE_UNKNOWN')
  })
})

describe('rows and order', () => {
  it('drops unreadable rows but keeps columns aligned', () => {
    const [t, f] = burn()
    const drop = new Set([10, 11, 20, 30])
    const keep = (c: string[]) => c.filter((_, i) => !drop.has(i))
    const t2 = [...t]
    const f2 = [...f]
    t2[10] = 'abc'
    f2[11] = ''
    t2[20] = ''
    f2[30] = 'x'
    const r = ok([t2, f2], map())
    expect(r.time.length).toBe(497)
    expect(r.report.rowsDropped).toBe(4)
    expect(codes(r)).toContain('MAP_ROWS_DROPPED')
    expect(r.time[150]).toBeCloseTo(Number(keep(t)[150]), 9)
    expect(r.thrust[150]).toBe(Number(keep(f)[150]))
  })

  it('sorts a mostly ordered file with a warning', () => {
    const [t, f] = burn()
    const t2 = [...t]
    ;[t2[200], t2[201]] = [t2[201], t2[200]]
    const r = ok([t2, f], map())
    expect(codes(r)).toContain('TIME_SORTED')
    for (let i = 1; i < r.time.length; i++) expect(r.time[i]).toBeGreaterThanOrEqual(r.time[i - 1])
  })

  it('refuses reversed time', () => {
    const [t, f] = burn()
    const r = buildSeries([[...t].reverse(), f], map())
    expect(r.ok).toBe(false)
    expect(codes(r)).toContain('MAP_TIME_NOT_MONOTONIC')
  })

  it('keeps repeated timestamps with a notice', () => {
    const [t, f] = burn()
    const t2 = [...t]
    t2[251] = t2[250]
    expect(codes(ok([t2, f], map()))).toContain('TIME_DUPLICATES')
  })

  it('rejects constant time', () => {
    const [, f] = burn()
    const r = buildSeries([f.map(() => '1'), f], map())
    expect(r.ok).toBe(false)
    expect(codes(r)).toContain('MAP_TIME_CONSTANT')
  })
})

describe('sampling warnings', () => {
  it('reports gaps', () => {
    const [t, f] = burn()
    const keep = (c: string[]) => c.filter((_, i) => i < 201 || i > 260)
    const r = ok([keep(t), keep(f)], map())
    expect(codes(r)).toContain('TIME_GAPS')
  })

  it('suspects a wrong time unit', () => {
    const [t, f] = burn()
    expect(codes(ok([t.map((x) => String(Number(x) * 500)), f], map()))).toContain('TIME_UNIT_SUSPECT')
  })

  it('warns about a low sample rate, but not at 10 Hz', () => {
    const [t, f] = burn()
    const slow = (c: string[]) => c.filter((_, i) => i % 50 === 0)
    expect(codes(ok([slow(t), slow(f)], map()))).toContain('LOW_SAMPLE_RATE')
    const ten = (c: string[]) => c.filter((_, i) => i % 10 === 0)
    expect(codes(ok([ten(t), ten(f)], map()))).not.toContain('LOW_SAMPLE_RATE')
  })
})

describe('pressure', () => {
  it('converts to pascals and stays aligned with dropped rows', () => {
    const [t, f] = burn()
    const p = f.map((v) => String(Number(v) * 10))
    const t2 = [...t]
    t2[5] = 'bad'
    const r = ok([t2, f, p], map({ pressureCol: 2, pressureUnit: 'psi' }))
    expect(r.pressure?.length).toBe(r.time.length)
    expect(r.pressure?.[150]).toBeCloseTo(Number(p.filter((_, i) => i !== 5)[150]) * 6894.757293168, 3)
    expect(r.source.pressureUnit).toBe('psi')
  })

  it('counts unreadable pressure cells', () => {
    const [t, f] = burn()
    const p = f.map((v, i) => (i === 150 ? 'x' : v))
    const r = ok([t, f, p], map({ pressureCol: 2 }))
    expect(codes(r)).toContain('MAP_PRESSURE_UNREADABLE')
    expect(r.pressure?.length).toBe(501)
  })
})

describe('error codes', () => {
  it('needs both columns, and different ones', () => {
    const [t, f] = burn()
    expect(codes(buildSeries([t, f], map({ thrustCol: null })))).toContain('MAP_NO_SELECTION')
    expect(codes(buildSeries([t, f], map({ timeCol: null })))).toContain('MAP_NO_SELECTION')
    expect(codes(buildSeries([t, f], map({ timeCol: 1 })))).toContain('MAP_SAME_SOURCE')
  })

  it('names unreadable time and thrust', () => {
    const [t, f] = burn()
    expect(codes(buildSeries([t.map(() => 'zzz'), f], map()))).toContain('MAP_TIME_UNREADABLE')
    expect(codes(buildSeries([t, f.map(() => 'zzz')], map()))).toContain('MAP_THRUST_UNREADABLE')
  })
})

describe('thruster-style recording (30,600 rows at 100 Hz)', () => {
  it('builds quickly and gives sensible metrics', () => {
    const t: string[] = []
    const f: string[] = []
    for (let i = 0; i < 30600; i++) {
      const sec = i / 100
      t.push(`2021-08-22 ${clock(8 * 360000 + i)}`)
      const on = sec >= 1.17 && sec <= 301.26
      f.push(on ? String(6 + 0.09 * Math.sin(i)) : '0')
    }
    const start = Date.now()
    const r = ok([t, f], map({ timeMode: 'clock' }))
    expect(Date.now() - start).toBeLessThan(3000)
    expect(r.report.durationSeconds).toBeCloseTo(305.99, 1)
    expect(r.report.sampleRateHz).toBeCloseTo(100, 3)
    const m = computeMetrics(r.time, r.thrust)
    expect(m).not.toBeNull()
    expect(m!.burnTime).toBeCloseTo(300.09, 0)
    expect(m!.motorClassification).toBe('K')
  })
})
