import { describe, it, expect } from 'vitest'
import { analyzeBaseline, applyBaseline } from '../../src/analysis/baseline'

/** 100 samples: quiet, an 8 N plateau in the middle, quiet again. */
function recording(pre: number, post: number, n = 100): number[] {
  return Array.from({ length: n }, (_, i) => (i >= 30 && i < 60 ? 8 + pre : i < 30 ? pre : post))
}

describe('analyzeBaseline', () => {
  it('finds the level before and after the burn', () => {
    const b = analyzeBaseline(recording(1, 1))
    expect(b.pre).toBe(1)
    expect(b.post).toBe(1)
    expect(b.drift).toBe(0)
    expect(b.noiseSigma).toBe(0)
  })

  it('reports drift when the zero level moved during the test', () => {
    const b = analyzeBaseline(recording(0, -0.4))
    expect(b.pre).toBe(0)
    expect(b.post).toBeCloseTo(-0.4, 9)
    expect(b.drift).toBeCloseTo(-0.4, 9)
  })

  it('measures noise from the quiet start (1.4826 × MAD)', () => {
    const f = recording(0, 0).map((v, i) => (i < 30 ? (i % 2 === 0 ? 0.1 : -0.1) : v))
    const b = analyzeBaseline(f)
    expect(b.noiseSigma).toBeCloseTo(1.4826 * 0.1, 6)
  })

  it('has no baseline when there is no quiet start or end', () => {
    const f = Array.from({ length: 100 }, (_, i) => (i >= 2 && i < 98 ? 8 : 0))
    const b = analyzeBaseline(f)
    expect(b.pre).toBeNull()
    expect(b.post).toBeNull()
    expect(b.drift).toBeNull()
  })

  it('gives nothing for flat, empty or very short recordings', () => {
    expect(analyzeBaseline(Array(100).fill(3)).pre).toBeNull()
    expect(analyzeBaseline([]).pre).toBeNull()
    expect(analyzeBaseline([0, 1, 2]).pre).toBeNull()
  })

  it('looks only at the first 20 % before ignition', () => {
    // 60 quiet samples then a burn: only the first 20 of 100 are used, which is plenty.
    const f = Array.from({ length: 100 }, (_, i) => (i < 5 ? 0.1 : i < 60 ? 0 : i < 80 ? 8 : 0))
    expect(analyzeBaseline(f).pre).toBe(0)
  })
})

describe('applyBaseline', () => {
  it('subtracts a fixed offset', () => {
    const b = analyzeBaseline(recording(1, 1))
    expect(applyBaseline([1, 2, 3], b)).toEqual([0, 1, 2])
  })

  it('removes a straight-line drift in linear mode', () => {
    const b = { pre: 0, post: -1, noiseSigma: 0, drift: -1 }
    const out = applyBaseline([0, -0.5, -1], b, 'linear')
    expect(out.map((v) => Math.abs(v))).toEqual([0, 0, 0])
  })

  it('falls back to the offset when there is no post level', () => {
    const b = { pre: 2, post: null, noiseSigma: 0, drift: null }
    expect(applyBaseline([2, 3], b, 'linear')).toEqual([0, 1])
  })
})
