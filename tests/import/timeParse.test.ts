import { describe, it, expect } from 'vitest'
import { detectDateOrder, parseClockCell, parseTimeColumn } from '../../src/import/core/timeParse'

describe('parseTimeColumn: numbers', () => {
  it('converts each unit to seconds', () => {
    expect(parseTimeColumn(['1', '2.5'], 's').seconds).toEqual([1, 2.5])
    const ms = parseTimeColumn(['1000', '2500'], 'ms').seconds
    expect(ms[0]).toBeCloseTo(1, 9)
    expect(ms[1]).toBeCloseTo(2.5, 9)
    expect(parseTimeColumn(['1000000'], 'us').seconds[0]).toBeCloseTo(1, 9)
    expect(parseTimeColumn(['2'], 'min').seconds).toEqual([120])
    expect(parseTimeColumn(['1629619200.5'], 'epochS').seconds).toEqual([1629619200.5])
    expect(parseTimeColumn(['1629619200500'], 'epochMs').seconds[0]).toBeCloseTo(1629619200.5, 3)
    expect(parseTimeColumn(['0.5'], 'excelDays').seconds).toEqual([43200])
  })

  it('gives NaN for blank or unreadable cells instead of 0', () => {
    const r = parseTimeColumn(['1', '', 'abc', '  ', '4'], 's').seconds
    expect(r[0]).toBe(1)
    expect(r[1]).toBeNaN()
    expect(r[2]).toBeNaN()
    expect(r[3]).toBeNaN()
    expect(r[4]).toBe(4)
  })
})

describe('parseClockCell', () => {
  const sec = (s: string) => parseClockCell(s)?.seconds

  it('reads time of day with fractions', () => {
    expect(sec('08:00:01.170')).toBeCloseTo(8 * 3600 + 1.17, 6)
    expect(sec('08:00:01,170')).toBeCloseTo(8 * 3600 + 1.17, 6)
    expect(sec('8:05:00')).toBe(8 * 3600 + 300)
  })

  it('reads AM and PM', () => {
    expect(sec('12:00:00 AM')).toBe(0)
    expect(sec('12:00:00 PM')).toBe(12 * 3600)
    expect(sec('08:00:00.010 PM')).toBeCloseTo(20 * 3600 + 0.01, 6)
    expect(sec('1:30:00 a.m.')).toBe(5400)
  })

  it('reads mm:ss.fff as elapsed time, not hours and minutes', () => {
    const e = parseClockCell('01:23.456')!
    expect(e.kind).toBe('elapsed')
    expect(e.seconds).toBeCloseTo(83.456, 9)
    expect(sec('00:05')).toBe(5)
  })

  it('reads dates before or after the time', () => {
    const a = sec('2021-08-22 08:00:00.000')!
    expect(sec('2021-08-22T08:00:00.000Z')).toBe(a)
    expect(sec('08:00:00.000 22/08/2021')).toBe(a)
    expect(sec('22.08.2021 08:00:00')).toBe(a)
    expect(sec('2021/08/22 08:00:00')).toBe(a)
    expect(sec('2021-08-23 08:00:00')! - a).toBe(86400)
  })

  it('honours the date order it is told', () => {
    expect(parseClockCell('03/04/2021 00:00:00', 'MDY')!.seconds).toBe(Date.UTC(2021, 2, 4) / 1000)
    expect(parseClockCell('03/04/2021 00:00:00', 'DMY')!.seconds).toBe(Date.UTC(2021, 3, 3) / 1000)
  })

  it('rejects text, impossible times and junk that a date parser might accept', () => {
    for (const s of ['', 'abc', 'Thrust 1', '25:00:00', '08:61:00', 'N/A', '12']) {
      expect(parseClockCell(s), s).toBeNull()
    }
  })
})

describe('detectDateOrder', () => {
  it('picks day-first when a first number is above 12, month-first when a second one is', () => {
    expect(detectDateOrder(['13/02/2021 10:00:00'])).toBe('DMY')
    expect(detectDateOrder(['02/13/2021 10:00:00'])).toBe('MDY')
    expect(detectDateOrder(['02/03/2021 10:00:00'])).toBe('DMY')
  })
})

describe('parseTimeColumn: clock times', () => {
  it('keeps order across midnight for times with no date', () => {
    const r = parseTimeColumn(['23:59:59.900', '23:59:59.950', '00:00:00.000', '00:00:00.050'], 'clock')
    expect(r.rollovers).toBe(1)
    const [a, b, c, d] = r.seconds
    expect(b - a).toBeCloseTo(0.05, 6)
    expect(c - b).toBeCloseTo(0.05, 6)
    expect(d - c).toBeCloseTo(0.05, 6)
  })

  it('does not treat a date-and-time column as wrapping', () => {
    const r = parseTimeColumn(['2021-08-22 23:59:59.900', '2021-08-23 00:00:00.100'], 'clock')
    expect(r.rollovers).toBe(0)
    expect(r.seconds[1] - r.seconds[0]).toBeCloseTo(0.2, 5)
  })

  it('marks unreadable cells as NaN', () => {
    const r = parseTimeColumn(['08:00:00', 'oops', '08:00:02'], 'clock')
    expect(r.seconds[1]).toBeNaN()
    expect(r.seconds[2] - r.seconds[0]).toBe(2)
  })
})
