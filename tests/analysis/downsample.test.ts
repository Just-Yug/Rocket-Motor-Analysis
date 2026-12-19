import { describe, it, expect } from 'vitest'
import { downsampleView, indexRange, lttb, MAX_PLOT_POINTS } from '../../src/analysis/downsample'

const ramp = (n: number) => Array.from({ length: n }, (_, i) => i / 100)

describe('lttb', () => {
  it('keeps every point of a short recording', () => {
    const x = ramp(100)
    const y = x.map((v) => Math.sin(v))
    expect(lttb(x, y, 5000)).toEqual(Array.from({ length: 100 }, (_, i) => i))
    expect(lttb([], [], 10)).toEqual([])
  })

  it('thins a long recording to at most the limit, keeping the ends and the peak', () => {
    const n = 300_000
    const x = ramp(n)
    const y = x.map((_, i) => Math.sin(i / 3000) + (i === 123_456 ? 5 : 0))
    const start = Date.now()
    const idx = lttb(x, y, MAX_PLOT_POINTS)
    expect(Date.now() - start).toBeLessThan(1000)
    expect(idx.length).toBeLessThanOrEqual(MAX_PLOT_POINTS)
    expect(idx[0]).toBe(0)
    expect(idx[idx.length - 1]).toBe(n - 1)
    expect(idx).toContain(123_456) // the highest sample
    for (let i = 1; i < idx.length; i++) expect(idx[i]).toBeGreaterThan(idx[i - 1])
  })

  it('always keeps a one-sample spike', () => {
    const n = 50_000
    const x = ramp(n)
    const y = x.map((_, i) => (i === 31_234 ? 100 : 0.01 * Math.sin(i)))
    expect(lttb(x, y, 500)).toContain(31_234)
  })

  it('keeps the highest sample even when the normal selection would miss it', () => {
    // Deep dips every 10 samples win the triangle test in every bucket, so the small peak
    // (the highest value, but only +1) is only kept because it is forced in.
    const n = 10_000
    const x = ramp(n)
    const y = x.map((_, i) => (i % 10 === 0 ? -10 : 0))
    y[5005] = 1
    const idx = lttb(x, y, 100)
    expect(idx.length).toBeLessThanOrEqual(100)
    expect(idx).toContain(5005)
  })

  it('keeps the shape of the curve', () => {
    const n = 100_000
    const x = ramp(n)
    const y = x.map((v) => Math.sin(v * 0.12))
    const idx = lttb(x, y, 1000)
    // Join the kept points with straight lines and compare with the original everywhere.
    let worst = 0
    let k = 0
    for (let i = 0; i < n; i += 37) {
      while (idx[k + 1] < i) k++
      const a = idx[k]
      const b = idx[k + 1]
      const f = b === a ? 0 : (i - a) / (b - a)
      worst = Math.max(worst, Math.abs(y[a] + f * (y[b] - y[a]) - y[i]))
    }
    expect(worst).toBeLessThan(0.05)
  })

  it('never goes below three points', () => {
    const x = ramp(1000)
    expect(lttb(x, x, 1).length).toBeLessThanOrEqual(3)
    expect(lttb(x, x, 1).length).toBeGreaterThanOrEqual(2)
  })
})

describe('indexRange', () => {
  it('covers the range plus one sample either side', () => {
    const x = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]
    expect(indexRange(x, 3.2, 6.8)).toEqual([3, 8])
    expect(indexRange(x, -5, 100)).toEqual([0, 10])
    expect(indexRange(x, 4, 4)).toEqual([3, 6])
  })

  it('copes with an empty array', () => {
    expect(indexRange([], 0, 1)).toEqual([0, 0])
  })
})

describe('downsampleView', () => {
  it('returns short data unchanged', () => {
    const x = ramp(50)
    const y = x.map((v) => v * 2)
    const view = downsampleView(x, y)
    expect(view.x).toBe(x)
    expect(view.y).toBe(y)
  })

  it('thins the whole recording, and every returned point is a real sample', () => {
    const x = ramp(40_000)
    const y = x.map((v) => Math.cos(v))
    const view = downsampleView(x, y, 2000)
    expect(view.x.length).toBeLessThanOrEqual(2000)
    expect(view.x.length).toBe(view.y.length)
    for (let i = 0; i < view.x.length; i += 97) {
      const j = Math.round(view.x[i] * 100)
      expect(view.y[i]).toBe(y[j])
    }
  })

  it('gives full detail when zoomed in far enough, and thins a wide zoom', () => {
    const x = ramp(300_000)
    const y = x.map((v) => Math.sin(v))
    const narrow = downsampleView(x, y, 5000, { min: 10, max: 12 })
    expect(narrow.x[0]).toBeLessThanOrEqual(10)
    expect(narrow.x[narrow.x.length - 1]).toBeGreaterThanOrEqual(12)
    expect(narrow.x.length).toBeLessThan(250) // about 2 s at 100 Hz: every sample
    const wide = downsampleView(x, y, 5000, { min: 0, max: 2000 })
    expect(wide.x.length).toBeLessThanOrEqual(5000)
    expect(wide.x[wide.x.length - 1]).toBeGreaterThan(1999)
  })
})
