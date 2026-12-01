import { describe, it, expect } from 'vitest'
import { decideOrientation, transposeWide } from '../../src/import/core/orientation'

describe('decideOrientation', () => {
  it('treats a few long rows as a wide layout', () => {
    expect(decideOrientation(2, 12)).toBe('wide')
    expect(decideOrientation(2, 24000)).toBe('wide')
    expect(decideOrientation(20, 60)).toBe('wide')
  })

  it('treats many rows, or a few columns, as the usual long layout', () => {
    expect(decideOrientation(1000, 3)).toBe('long')
    expect(decideOrientation(5, 3)).toBe('long')
    expect(decideOrientation(4, 8)).toBe('long')
    expect(decideOrientation(21, 100)).toBe('long')
  })
})

describe('transposeWide', () => {
  it('turns rows into columns', () => {
    const t = transposeWide([['1', '2', '3'], ['4', '5', '6']], '.')
    expect(t.rows).toEqual([['1', '4'], ['2', '5'], ['3', '6']])
    expect(t.header).toBeNull()
    expect(t.ragged).toBe(false)
  })

  it('uses leading text cells as headers', () => {
    const t = transposeWide([['Time', '0', '1', '2'], ['Thrust', '5', '6', '7']], '.')
    expect(t.header).toEqual(['Time', 'Thrust'])
    expect(t.rows).toEqual([['0', '5'], ['1', '6'], ['2', '7']])
  })

  it('cuts to the shortest row and reports uneven rows', () => {
    const t = transposeWide([['1', '2', '3'], ['4', '5']], '.')
    expect(t.rows).toEqual([['1', '4'], ['2', '5']])
    expect(t.ragged).toBe(true)
  })
})
