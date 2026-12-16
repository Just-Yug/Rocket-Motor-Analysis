import { describe, it, expect } from 'vitest'
import { detectBurns } from '../../src/analysis/detectBurns'
import { DETECTION_DEFAULTS } from '../../src/analysis/constants'
import { analyzeTest, autoTrimRange, computeMetrics, findIgnitionAndBurnout, rangeForBurn } from '../../src/utils'

/** n samples at `hz`, thrust given by f(t). */
function make(seconds: number, hz: number, f: (t: number, i: number) => number) {
  const n = Math.round(seconds * hz) + 1
  const time = Array.from({ length: n }, (_, i) => i / hz)
  const thrust = time.map((t, i) => f(t, i))
  return { time, thrust }
}

const plateau = (from: number, to: number, level = 8) => (t: number) => (t >= from && t < to ? level : 0)

describe('detectBurns: clean recordings', () => {
  it('finds one burn with the same ignition and burnout as the simple V1 rule', () => {
    const { time, thrust } = make(10, 100, plateau(2, 3))
    const d = detectBurns(time, thrust)
    expect(d.failure).toBeUndefined()
    expect(d.burns).toHaveLength(1)
    expect(d.selected).toBe(0)
    expect(d.notes).toEqual([])
    expect(d.spikes).toEqual([])
    const v1 = findIgnitionAndBurnout(time, thrust)
    expect(d.burns[0].ignition).toBe(v1?.ignition)
    expect(d.burns[0].burnout).toBe(v1?.burnout)
    expect(d.burns[0].peak).toBe(8)
    expect(d.burns[0].impulse).toBeCloseTo(8 * 0.99, 6)
  })

  it('agrees with V1 on shaped burns at several sample rates', () => {
    const shapes: Array<[string, (t: number) => number]> = [
      ['triangle', (t) => (t < 2 ? 0 : t < 3 ? (t - 2) * 10 : t < 5 ? Math.max(0, 10 - (t - 3) * 5) : 0)],
      ['progressive', (t) => (t >= 1 && t < 4 ? 2 + (t - 1) * 3 : 0)],
      ['regressive', (t) => (t >= 1 && t < 4 ? 12 - (t - 1) * 3 : 0)],
    ]
    for (const hz of [10, 20, 100, 500]) {
      for (const [name, f] of shapes) {
        const { time, thrust } = make(8, hz, f)
        const d = detectBurns(time, thrust)
        const v1 = findIgnitionAndBurnout(time, thrust)
        expect(d.burns, `${name} @ ${hz} Hz`).toHaveLength(1)
        expect(d.burns[0].ignition, `${name} @ ${hz} Hz ignition`).toBe(v1?.ignition)
        expect(d.burns[0].burnout, `${name} @ ${hz} Hz burnout`).toBe(v1?.burnout)
      }
    }
  })

  it('handles a very short motor and pads it by half its length', () => {
    const { time, thrust } = make(3, 1000, plateau(1, 1.3, 20))
    const d = detectBurns(time, thrust)
    expect(d.burns).toHaveLength(1)
    const range = autoTrimRange(time, thrust)!
    // burn lasts 0.299 s, so the padding is about 0.15 s, not 2 s
    expect(range.start).toBeCloseTo(1 - 0.1495, 3)
    expect(range.end).toBeCloseTo(1.299 + 0.1495, 3)
  })

  it('reads a 300 s recording of 30,600 rows quickly (class K)', () => {
    const { time, thrust } = make(305.99, 100, (t, i) => (t >= 1.17 && t <= 301.26 ? 6 + 0.09 * Math.sin(i) : 0))
    const start = Date.now()
    const d = detectBurns(time, thrust)
    expect(Date.now() - start).toBeLessThan(1000)
    expect(d.burns).toHaveLength(1)
    const m = computeMetrics(time, thrust)
    expect(m?.burnTime).toBeCloseTo(300.09, 0)
    expect(m?.motorClassification).toBe('K')
  })
})

describe('detectBurns: awkward recordings', () => {
  it('ignores a spike taller than the burn and says so', () => {
    const { time, thrust } = make(10, 100, (t) => (t >= 4 && t < 6 ? 8 : t >= 1 && t < 1.02 ? 20 : 0))
    const d = detectBurns(time, thrust)
    expect(d.burns).toHaveLength(1)
    expect(d.burns[0].ignition).toBe(4)
    expect(d.spikes).toHaveLength(1)
    expect(d.notes).toContain('PRE_IGNITION_SPIKE')
    expect(d.peak).toBeCloseTo(8, 9) // the spike does not set the threshold
  })

  it('ignores a one-sample spike shorter than the sustained time', () => {
    const { time, thrust } = make(10, 100, (t, i) => (i === 150 ? 5 : plateau(4, 6)(t)))
    const d = detectBurns(time, thrust)
    expect(d.burns).toHaveLength(1)
    expect(d.spikes).toHaveLength(1)
    expect(d.notes).toContain('PRE_IGNITION_SPIKE')
  })

  it('treats a noisy tail hovering at the threshold as one burn, not many', () => {
    // 8 N burn, then a 1 s tail oscillating around 5 % of peak (0.4 N) between 0.3 and 0.5 N.
    const { time, thrust } = make(10, 100, (t, i) =>
      t >= 2 && t < 4 ? 8 : t >= 4 && t < 5 ? 0.4 + 0.1 * Math.sin(i * 2.1) : 0,
    )
    const d = detectBurns(time, thrust)
    expect(d.burns).toHaveLength(1)
    expect(d.burns[0].burnout).toBeGreaterThan(4)
    expect(d.burns[0].burnout).toBeLessThan(5)
  })

  it('keeps a long weak tail and its later blips in one burn (hysteresis)', () => {
    // 8 N burn to 4 s, then a tail at 0.3 N (below the 0.4 N threshold but above the re-arm
    // level of 0.2 N) with two 0.08 s blips back above the threshold. Without hysteresis the
    // burn would end at 4 s and each blip would become a burn of its own.
    const { time, thrust } = make(10, 100, (t) => {
      if (t >= 2 && t < 4) return 8
      if ((t >= 4.2 && t < 4.28) || (t >= 4.4 && t < 4.48)) return 0.5
      return t >= 4 && t < 4.6 ? 0.3 : 0
    })
    const d = detectBurns(time, thrust)
    expect(d.burns).toHaveLength(1)
    expect(d.burns[0].burnout).toBeCloseTo(4.47, 9)
    // A tail that drops to zero for longer than the hold time does end the burn.
    const gap = make(10, 100, (t) => (t >= 2 && t < 4 ? 8 : t >= 5 && t < 5.1 ? 0.5 : 0))
    expect(detectBurns(gap.time, gap.thrust).burns).toHaveLength(2)
  })

  it('measures the threshold above a sensor offset', () => {
    const { time, thrust } = make(10, 100, (t) => 1 + plateau(2, 3)(t))
    const d = detectBurns(time, thrust)
    expect(d.baseline.pre).toBe(1)
    expect(d.burns).toHaveLength(1)
    expect(d.burns[0].ignition).toBe(2)
    expect(d.burns[0].burnout).toBeCloseTo(2.99, 9)
    expect(d.threshold).toBeCloseTo(0.4, 9)
  })

  it('copes with a sensor that drifts down during the test', () => {
    const { time, thrust } = make(10, 100, (t) => plateau(2, 3)(t) - 0.02 * t)
    const d = detectBurns(time, thrust)
    expect(d.burns).toHaveLength(1)
    expect(d.baseline.drift).not.toBeNull()
    expect(d.baseline.drift as number).toBeLessThan(0)
  })

  it('lists two burns and selects the one with the most impulse', () => {
    const { time, thrust } = make(10, 100, (t) => plateau(2, 3, 5)(t) + plateau(6, 8, 8)(t))
    const d = detectBurns(time, thrust)
    expect(d.burns).toHaveLength(2)
    expect(d.selected).toBe(1)
    expect(d.burns[1].impulse).toBeGreaterThan(d.burns[0].impulse)
  })

  it('lists every burn of a 40-pulse train and selects the strongest', () => {
    const { time, thrust } = make(45, 100, (t) => {
      const k = Math.floor(t)
      if (k >= 1 && k <= 40 && t - k < 0.5) return 3 + (k % 7)
      return 0
    })
    const d = detectBurns(time, thrust)
    expect(d.burns).toHaveLength(40)
    const best = d.burns.reduce((a, b) => (b.impulse > a.impulse ? b : a))
    expect(d.burns[d.selected]).toBe(best)
    expect(best.peak).toBe(9)
  })

  it('notes a recording that starts in the burn', () => {
    const { time, thrust } = make(6, 100, plateau(0, 2))
    const d = detectBurns(time, thrust)
    expect(d.burns).toHaveLength(1)
    expect(d.notes).toContain('RECORDING_STARTS_IN_BURN')
  })

  it('notes a recording that ends in the burn and uses the last sample as burnout', () => {
    const { time, thrust } = make(10, 100, plateau(8, 20))
    const d = detectBurns(time, thrust)
    expect(d.notes).toContain('RECORDING_ENDS_IN_BURN')
    expect(d.burns[0].burnout).toBe(time[time.length - 1])
  })
})

describe('detectBurns: every failure has a reason', () => {
  it('reports no data', () => {
    expect(detectBurns([], []).failure).toBe('NO_DATA')
    expect(detectBurns([0, 1], [NaN, NaN]).failure).toBe('NO_DATA')
  })

  it('reports flat thrust', () => {
    const { time, thrust } = make(5, 100, () => 3)
    expect(detectBurns(time, thrust).failure).toBe('FLAT')
  })

  it('reports no burn for all-negative or tiny-noise data', () => {
    const neg = make(5, 100, (_, i) => -1 - (i % 3) * 0.1)
    expect(detectBurns(neg.time, neg.thrust).failure).toBe('NO_BURN')
    expect(detectBurns(neg.time, neg.thrust).burns).toEqual([])
  })

  it('reports only spikes when nothing is sustained', () => {
    const { time, thrust } = make(5, 100, (_, i) => (i === 100 || i === 300 ? 5 : 0))
    const d = detectBurns(time, thrust)
    expect(d.failure).toBe('ONLY_SPIKES')
    expect(d.burns).toEqual([])
  })

  it('reports a burn that is a single sample long', () => {
    const { time, thrust } = make(10, 10, (_, i) => (i === 50 ? 8 : 0))
    expect(detectBurns(time, thrust).failure).toBe('BURN_TOO_SHORT')
  })
})

describe('analyzeTest and rangeForBurn', () => {
  it('analyses only the trimmed data, so a trim can pick one of several burns', () => {
    const { time, thrust } = make(10, 100, (t) => plateau(2, 3, 5)(t) + plateau(6, 8, 8)(t))
    const both = analyzeTest({ time, thrust, trimRange: null })
    expect(both.detection.burns).toHaveLength(2)
    const first = analyzeTest({ time, thrust, trimRange: { start: 1, end: 4 } })
    expect(first.detection.burns).toHaveLength(1)
    expect(first.metrics?.peakThrust).toBe(5)
    expect(first.time[0]).toBe(1)
  })

  it('keeps the failure reason when there are no metrics', () => {
    const { time, thrust } = make(5, 100, () => 3)
    const a = analyzeTest({ time, thrust, trimRange: null })
    expect(a.metrics).toBeNull()
    expect(a.detection.failure).toBe('FLAT')
  })

  it('pads by the shorter of the maximum and half the burn, and clamps to the data', () => {
    const time = Array.from({ length: 1001 }, (_, i) => i / 100)
    const burn = { ignition: 4, burnout: 5 }
    expect(rangeForBurn(time, burn)).toEqual({ start: 3.5, end: 5.5 })
    expect(rangeForBurn(time, { ignition: 0.2, burnout: 9.9 })).toEqual({ start: 0, end: 10 })
    expect(DETECTION_DEFAULTS.paddingSec).toBe(2)
  })
})
