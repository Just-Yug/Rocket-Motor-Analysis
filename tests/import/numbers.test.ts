import { describe, it, expect } from 'vitest'
import { detectDecimal, isNumeric, normalizeColumns, normalizeNumber } from '../../src/import/core/numbers'

describe('normalizeNumber (decimal point)', () => {
  it('keeps ordinary numbers as they are', () => {
    expect(normalizeNumber('1.5', '.')).toEqual({ text: '1.5' })
    expect(normalizeNumber('-0.25e3', '.')).toEqual({ text: '-0.25e3' })
    expect(normalizeNumber('  42 ', '.')).toEqual({ text: '42' })
  })

  it('removes thousands separators', () => {
    expect(normalizeNumber('1,234.5', '.')?.text).toBe('1234.5')
    expect(normalizeNumber('1,234,567', '.')?.text).toBe('1234567')
    expect(normalizeNumber('1 234.5', '.')?.text).toBe('1234.5')
  })

  it('reads a Unicode minus sign and no-break spaces', () => {
    expect(normalizeNumber('\u22125.5', '.')?.text).toBe('-5.5')
    expect(normalizeNumber('1\u00A0234.5', '.')?.text).toBe('1234.5')
  })

  it('splits a unit written after the number', () => {
    expect(normalizeNumber('5.2 N', '.')).toEqual({ text: '5.2', unit: 'N' })
    expect(normalizeNumber('12ms', '.')).toEqual({ text: '12', unit: 'ms' })
    expect(normalizeNumber('0.5 kgf', '.')).toEqual({ text: '0.5', unit: 'kgf' })
  })

  it('does not treat text, dates, times or sentinels as numbers', () => {
    for (const s of ['nan', 'ovf', '--', '', 'abc', '12:30', '08:00 AM', '2021-08-22', '12 PM', '#DIV/0!', '1,5']) {
      expect(normalizeNumber(s, '.'), s).toBeNull()
    }
  })
})

describe('normalizeNumber (decimal comma)', () => {
  it('converts the comma to a point', () => {
    expect(normalizeNumber('0,01', ',')?.text).toBe('0.01')
    expect(normalizeNumber('-12,5', ',')?.text).toBe('-12.5')
    expect(normalizeNumber('1,5e3', ',')?.text).toBe('1.5e3')
  })

  it('removes point and space thousands separators', () => {
    expect(normalizeNumber('1.234,5', ',')?.text).toBe('1234.5')
    expect(normalizeNumber('1 234,5', ',')?.text).toBe('1234.5')
  })

  it('still accepts plain point decimals in the same file', () => {
    expect(normalizeNumber('2.5', ',')?.text).toBe('2.5')
  })

  it('handles units', () => {
    expect(normalizeNumber('5,2 N', ',')).toEqual({ text: '5.2', unit: 'N' })
  })
})

describe('isNumeric', () => {
  it('matches normalizeNumber', () => {
    expect(isNumeric('3.14', '.')).toBe(true)
    expect(isNumeric('hello', '.')).toBe(false)
  })
})

describe('detectDecimal', () => {
  it('picks the comma when comma-decimals dominate', () => {
    expect(detectDecimal(['0,01', '0,02', '1,5', '2'])).toBe(',')
  })

  it('picks the point for ordinary data', () => {
    expect(detectDecimal(['0.01', '0.02', '1.5'])).toBe('.')
  })

  it('treats 1,234 as a thousands separator, not a decimal comma', () => {
    expect(detectDecimal(['1,234', '2,345', '3,456'])).toBe('.')
    expect(detectDecimal(['1,234.5', '2,345.6'])).toBe('.')
  })

  it('defaults to the point when there is no evidence', () => {
    expect(detectDecimal(['1', '2', '3'])).toBe('.')
    expect(detectDecimal([])).toBe('.')
  })
})

describe('normalizeColumns', () => {
  it('converts numeric columns in place and leaves text columns alone', () => {
    const rows = [
      ['2021-08-22 08:00:00', '0,5', 'a'],
      ['2021-08-22 08:00:01', '1,5', 'b'],
      ['2021-08-22 08:00:02', '2,5', 'c'],
    ]
    const units = normalizeColumns(rows, ',')
    expect(rows.map((r) => r[1])).toEqual(['0.5', '1.5', '2.5'])
    expect(rows.map((r) => r[0])).toEqual(['2021-08-22 08:00:00', '2021-08-22 08:00:01', '2021-08-22 08:00:02'])
    expect(rows.map((r) => r[2])).toEqual(['a', 'b', 'c'])
    expect(units).toEqual([undefined, undefined, undefined])
  })

  it('reports a unit written after most of the numbers in a column', () => {
    const rows = [['1 N'], ['2 N'], ['3 N']]
    const units = normalizeColumns(rows, '.')
    expect(rows.map((r) => r[0])).toEqual(['1', '2', '3'])
    expect(units[0]).toBe('N')
  })

  it('leaves a column alone when under 60% of its cells are numbers', () => {
    const rows = [['0.0'], ['nan'], ['ovf'], ['--'], ['3.0']]
    normalizeColumns(rows, '.')
    expect(rows.map((r) => r[0])).toEqual(['0.0', 'nan', 'ovf', '--', '3.0'])
  })

  it('does not turn blank cells into zeros', () => {
    const rows = [['1'], [''], ['3']]
    normalizeColumns(rows, '.')
    expect(rows.map((r) => r[0])).toEqual(['1', '', '3'])
  })
})
