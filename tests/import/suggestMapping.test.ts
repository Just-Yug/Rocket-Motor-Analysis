import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { readText } from '../../src/import/text/readText'
import { prepareColumns } from '../../src/import/core/prepareColumns'
import { profileColumn } from '../../src/import/core/columnStats'
import { assumptionNotices, suggestMapping } from '../../src/import/core/suggestMapping'

const enc = (s: string) => new TextEncoder().encode(s)
const fixture = (name: string) =>
  new Uint8Array(readFileSync(new URL(`../fixtures/text/${name}`, import.meta.url)))

function suggest(bytes: Uint8Array, name = 'x.csv') {
  const r = readText(bytes, name)
  if (!r.ok) throw new Error('read failed: ' + r.diagnostics.map((d) => d.code).join())
  const { headers, columns } = prepareColumns(r.table)
  const profiles = columns.map((c, i) => profileColumn(i, headers[i], c))
  return { headers, columns, profiles, s: suggestMapping(headers, profiles) }
}

function csv(header: string, rows: Array<Array<string | number>>): Uint8Array {
  return enc([header, ...rows.map((r) => r.join(','))].join('\n'))
}
const seq = (n: number, f: (i: number) => Array<string | number>) => Array.from({ length: n }, (_, i) => f(i))

describe('suggestMapping from files', () => {
  it('picks time and thrust in a plain file', () => {
    const { s } = suggest(fixture('comma-basic.csv'))
    expect(s.mapping).toMatchObject({ timeCol: 0, thrustCol: 1, timeMode: 's', thrustUnit: 'N' })
  })

  it('reads units from labels', () => {
    const { s } = suggest(fixture('semicolon-decimal-comma.csv'))
    expect(s.mapping).toMatchObject({ timeCol: 0, thrustCol: 1, timeMode: 's', thrustUnit: 'N' })
    expect(s.assumed.thrustUnit).toBe(false)
  })

  it('finds the timestamp and thrust columns of a thruster-style file', () => {
    const lines = ['time,ton,thrust,mfr,vl,anomaly_code']
    for (let i = 0; i < 300; i++) {
      const cs = i
      const sec = String(Math.floor(cs / 100)).padStart(2, '0')
      lines.push(`2021-08-22 08:00:${sec}.${String(cs % 100).padStart(2, '0')}0,${i > 117 ? 1 : 0},${i > 117 ? 6 : 0.01 * (i % 3)},${i % 7},${i % 2},0`)
    }
    const { s } = suggest(enc(lines.join('\n')))
    expect(s.mapping.timeCol).toBe(0)
    expect(s.mapping.timeMode).toBe('clock')
    expect(s.mapping.thrustCol).toBe(2)
  })

  it('reads ms and lbf from column labels', () => {
    const { s } = suggest(csv('timestamp_ms,thrust_lbf,temp_casing_f', seq(200, (i) => [i * 5, i > 40 && i < 160 ? 2 : 0, 70 + (i % 4)])))
    expect(s.mapping).toMatchObject({ timeCol: 0, timeMode: 'ms', thrustCol: 1, thrustUnit: 'lbf' })
  })

  it('assumes ms when a bare time column steps by 5', () => {
    const { s } = suggest(csv('t,F', seq(200, (i) => [i * 5, i > 40 && i < 160 ? 8 : 0])))
    expect(s.mapping.timeMode).toBe('ms')
    expect(s.assumed.timeMode).not.toBeNull()
    expect(s.assumed.thrustUnit).toBe(true)
  })

  it('recognises Unix milliseconds', () => {
    const { s } = suggest(csv('time,thrust', seq(200, (i) => [1629619200000 + i * 10, i > 40 && i < 160 ? 8 : 0])))
    expect(s.mapping.timeMode).toBe('epochMs')
  })

  it('recognises Excel day fractions', () => {
    const { s } = suggest(csv('time,thrust', seq(200, (i) => [(i * 0.01 / 86400).toFixed(12), i > 40 && i < 160 ? 8 : 0])))
    expect(s.mapping.timeMode).toBe('excelDays')
  })

  it('uses a sample rate when the only counter-like column is an index', () => {
    const { s } = suggest(csv('n,thrust', seq(200, (i) => [i + 1, i > 40 && i < 160 ? 8 : 0])))
    expect(s.mapping.timeCol).toBeNull()
    expect(s.mapping.timeMode).toBe('rate')
    expect(s.mapping.thrustCol).toBe(1)
  })

  it('finds a pressure column and its unit', () => {
    const { s } = suggest(csv('time,thrust,pressure_bar', seq(200, (i) => [i / 100, i > 40 && i < 160 ? 8 : 0, i > 40 && i < 160 ? 20 : 1])))
    expect(s.mapping).toMatchObject({ pressureCol: 2, pressureUnit: 'bar' })
    expect(s.assumed.pressureUnit).toBe(false)
  })

  it('assumes bar when the pressure label has no unit', () => {
    const { s } = suggest(csv('time,thrust,chamber pressure', seq(200, (i) => [i / 100, i > 40 && i < 160 ? 8 : 0, i > 40 && i < 160 ? 20 : 1])))
    expect(s.mapping.pressureUnit).toBe('bar')
    expect(s.assumed.pressureUnit).toBe(true)
  })
})

describe('assumptionNotices', () => {
  it('shows a notice only while the user keeps the guess', () => {
    const { s } = suggest(csv('t,F', seq(200, (i) => [i * 5, i > 40 && i < 160 ? 8 : 0])))
    const codes = (m: typeof s.mapping) => assumptionNotices(m, s).map((d) => d.code)
    expect(codes(s.mapping)).toEqual(expect.arrayContaining(['MAP_TIME_UNIT_ASSUMED', 'MAP_THRUST_UNIT_ASSUMED']))
    expect(codes({ ...s.mapping, timeMode: 's' })).not.toContain('MAP_TIME_UNIT_ASSUMED')
    expect(codes({ ...s.mapping, thrustUnit: 'kN' })).not.toContain('MAP_THRUST_UNIT_ASSUMED')
  })
})

describe('prepareColumns', () => {
  it('uses the first row as header when it has text', () => {
    const p = prepareColumns([['time', 'thrust'], ['0', '1'], ['1', '2']])
    expect(p.headers).toEqual(['time', 'thrust'])
    expect(p.columns).toEqual([['0', '1'], ['1', '2']])
  })

  it('names columns when there is no header', () => {
    const p = prepareColumns([['0', '1'], ['1', '2'], ['2', '3']])
    expect(p.headers).toEqual(['Column 1', 'Column 2'])
    expect(p.columns[0]).toEqual(['0', '1', '2'])
  })

  it('turns a wide table with labels into columns', () => {
    const times = Array.from({ length: 12 }, (_, i) => String(i))
    const p = prepareColumns([['Time', ...times], ['Thrust', ...times.map((x) => String(Number(x) * 2))]])
    expect(p.headers).toEqual(['Time', 'Thrust'])
    expect(p.columns[0].length).toBe(12)
    expect(p.columns[1][3]).toBe('6')
  })

  it('turns a wide table without labels into Row N columns', () => {
    const times = Array.from({ length: 12 }, (_, i) => String(i))
    const p = prepareColumns([times, times])
    expect(p.headers).toEqual(['Row 1', 'Row 2'])
  })

  it('pads ragged rows with empty cells', () => {
    const p = prepareColumns([['a', 'b', 'c'], ['1', '2'], ['3', '4', '5']])
    expect(p.columns[2]).toEqual(['', '5'])
  })

  it('handles an empty table', () => {
    expect(prepareColumns([])).toEqual({ headers: [], columns: [] })
  })
})
