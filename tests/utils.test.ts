import { describe, it, expect } from 'vitest'
import {
  applyTrim,
  autoTrimRange,
  buildMotorDesignation,
  classifyMotor,
  computeMetrics,
  countUpwardCrossings,
  findIgnitionAndBurnout,
  findSustainedIgnition,
  getBurnWindow,
  trapezoidalIntegral,
} from '../src/utils'

// Regression tests for the V1 calculations. They pin down today's behaviour so later
// foundation slices cannot change it by accident.

// 10 s recording at 100 Hz: 0 N, then a flat 8 N burn from t = 2 s to t = 3 s, then 0 N.
// Total impulse = 8 N·s, burn time = 1 s, average thrust = 8 N, class C, designation C8.
function makeBurn(spikeAt?: number): { time: number[]; thrust: number[] } {
  const time: number[] = []
  const thrust: number[] = []
  for (let i = 0; i <= 1000; i++) {
    const t = i / 100
    time.push(t)
    thrust.push(t >= 2 && t <= 3 ? 8 : 0)
  }
  if (spikeAt !== undefined) thrust[Math.round(spikeAt * 100)] = 3 // one-sample spike
  return { time, thrust }
}

describe('countUpwardCrossings', () => {
  it('counts one crossing for a clean burn', () => {
    const { thrust } = makeBurn()
    expect(countUpwardCrossings(thrust)).toBe(1)
  })

  it('counts two crossings when a pre-ignition spike is present', () => {
    const { thrust } = makeBurn(0.5)
    expect(countUpwardCrossings(thrust)).toBe(2)
  })

  it('returns 0 for empty or single-sample input', () => {
    expect(countUpwardCrossings([])).toBe(0)
    expect(countUpwardCrossings([5])).toBe(0)
  })
})

describe('findIgnitionAndBurnout / autoTrimRange', () => {
  it('finds ignition and burnout times', () => {
    const { time, thrust } = makeBurn()
    expect(findIgnitionAndBurnout(time, thrust)).toEqual({ ignition: 2, burnout: 3 })
  })

  it('pads a short burn by half its length, clamped to the recorded data', () => {
    // The burn lasts 1 s, so the padding is 0.5 s on each side (owner's rule, D-026).
    const { time, thrust } = makeBurn()
    expect(autoTrimRange(time, thrust)).toEqual({ start: 1.5, end: 3.5 })
  })

  it('pads a long burn by 2 s, clamped to the recorded data', () => {
    const time = Array.from({ length: 121 }, (_, i) => i / 10)
    const thrust = time.map((_, i) => (i >= 40 && i < 100 ? 8 : 0))
    const range = autoTrimRange(time, thrust)
    expect(range?.start).toBeCloseTo(2, 9)
    expect(range?.end).toBeCloseTo(11.9, 9)
    // Near the ends of the recording the range stops at the recorded data.
    const early = time.map((_, i) => (i >= 5 && i < 60 ? 8 : 0))
    expect(autoTrimRange(time, early)?.start).toBe(0)
  })

  it('returns null for empty data', () => {
    expect(findIgnitionAndBurnout([], [])).toBeNull()
    expect(autoTrimRange([], [])).toBeNull()
  })
})

describe('applyTrim', () => {
  it('returns the original arrays when there is no trim range', () => {
    const { time, thrust } = makeBurn()
    const result = applyTrim(time, thrust, null)
    expect(result.time).toBe(time)
    expect(result.thrust).toBe(thrust)
  })

  it('keeps only points inside the range, inclusive of both ends', () => {
    const { time, thrust } = makeBurn()
    const result = applyTrim(time, thrust, { start: 1, end: 4 })
    expect(result.time[0]).toBe(1)
    expect(result.time[result.time.length - 1]).toBe(4)
    expect(result.time.length).toBe(301)
    expect(result.thrust.length).toBe(301)
  })
})

describe('trapezoidalIntegral', () => {
  it('integrates a triangle', () => {
    expect(trapezoidalIntegral([0, 1, 2], [0, 10, 0])).toBeCloseTo(10, 9)
  })
})

describe('findSustainedIgnition', () => {
  it('finds ignition at 2 s', () => {
    const { time, thrust } = makeBurn()
    expect(findSustainedIgnition(time, thrust)).toBe(2)
  })

  it('ignores a one-sample spike before ignition', () => {
    const { time, thrust } = makeBurn(0.5)
    expect(findSustainedIgnition(time, thrust)).toBe(2)
  })
})

describe('getBurnWindow', () => {
  it('returns exactly the ignition-to-burnout samples', () => {
    const { time, thrust } = makeBurn()
    const w = getBurnWindow(time, thrust)
    expect(w).not.toBeNull()
    expect(w!.ignition).toBe(2)
    expect(w!.burnout).toBe(3)
    expect(w!.time.length).toBe(101)
  })
})

describe('computeMetrics', () => {
  it('computes the V1 metrics for a clean burn', () => {
    const { time, thrust } = makeBurn()
    const m = computeMetrics(time, thrust)
    expect(m).not.toBeNull()
    expect(m!.totalImpulse).toBeCloseTo(8, 6)
    expect(m!.peakThrust).toBe(8)
    expect(m!.burnTime).toBeCloseTo(1, 9)
    expect(m!.averageThrust).toBeCloseTo(8, 6)
    expect(m!.motorClassification).toBe('C')
    expect(m!.motorDesignation).toBe('C8')
  })

  it('is not affected by trim padding around the burn', () => {
    const { time, thrust } = makeBurn()
    const trimmed = applyTrim(time, thrust, { start: 0, end: 5 })
    const m = computeMetrics(trimmed.time, trimmed.thrust)
    expect(m!.totalImpulse).toBeCloseTo(8, 6)
    expect(m!.burnTime).toBeCloseTo(1, 9)
  })

  it('returns null when there are fewer than 2 samples', () => {
    expect(computeMetrics([], [])).toBeNull()
    expect(computeMetrics([0], [1])).toBeNull()
  })
})

describe('large recordings (regression for the Math.max(...array) crash)', () => {
  it('handles 300,000 samples without throwing', () => {
    const n = 300_000
    const time = new Array<number>(n)
    const thrust = new Array<number>(n)
    for (let i = 0; i < n; i++) {
      const t = i / 1000
      time[i] = t
      thrust[i] = t >= 100 && t <= 101 ? 8 : 0
    }
    expect(() => countUpwardCrossings(thrust)).not.toThrow()
    expect(() => autoTrimRange(time, thrust)).not.toThrow()
    const m = computeMetrics(time, thrust)
    expect(m).not.toBeNull()
    expect(m!.totalImpulse).toBeCloseTo(8, 4)
    expect(m!.peakThrust).toBe(8)
  })
})

describe('classifyMotor / buildMotorDesignation', () => {
  it('uses the NAR/Tripoli bands, with the upper bound inclusive', () => {
    expect(classifyMotor(0.5)).toBe('1/4A')
    expect(classifyMotor(1.25)).toBe('1/2A')
    expect(classifyMotor(2.5)).toBe('A')
    expect(classifyMotor(2.51)).toBe('B')
    expect(classifyMotor(10)).toBe('C')
    expect(classifyMotor(10.01)).toBe('D')
    expect(classifyMotor(50000)).toBe('O+')
  })

  it('builds designations, with an optional ejection delay', () => {
    expect(buildMotorDesignation('C', 5.6)).toBe('C6')
    expect(buildMotorDesignation('C', 5.6, 3)).toBe('C6-3')
  })
})
