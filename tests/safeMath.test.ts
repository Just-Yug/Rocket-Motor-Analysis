import { describe, it, expect } from 'vitest'
import { maxOf, minOf } from '../src/shared/safeMath'

describe('maxOf / minOf', () => {
  it('find the largest and smallest values', () => {
    expect(maxOf([3, -1, 7, 2])).toBe(7)
    expect(minOf([3, -1, 7, 2])).toBe(-1)
  })

  it('return -Infinity / Infinity for empty input, like Math.max / Math.min', () => {
    expect(maxOf([])).toBe(-Infinity)
    expect(minOf([])).toBe(Infinity)
  })

  it('skip NaN entries instead of returning NaN', () => {
    expect(maxOf([1, NaN, 5, NaN])).toBe(5)
    expect(minOf([4, NaN, 2])).toBe(2)
  })

  it('work on arrays far larger than Math.max(...array) can handle', () => {
    const big = new Array<number>(2_000_000).fill(1)
    big[1_234_567] = 42
    big[7] = -9
    expect(maxOf(big)).toBe(42)
    expect(minOf(big)).toBe(-9)
  })

  it('accept typed arrays', () => {
    expect(maxOf(new Float64Array([0.5, 2.5, 1.5]))).toBe(2.5)
  })
})
