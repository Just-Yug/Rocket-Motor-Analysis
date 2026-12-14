import { describe, it, expect } from 'vitest'
import * as XLSX from 'xlsx'
import { EXCEL_MAX_BYTES, failureDiagnostic, readExcel } from '../../src/import/excel/readExcel'
import { prepareColumns } from '../../src/import/core/prepareColumns'
import { profileColumn } from '../../src/import/core/columnStats'
import { suggestMapping } from '../../src/import/core/suggestMapping'
import { buildSeries } from '../../src/import/core/buildTest'

type Cell = string | number | null
interface SheetDef {
  name: string
  aoa: Cell[][]
  /** Changes the worksheet after it is created (merges, cell formats, error cells). */
  tweak?: (ws: XLSX.WorkSheet) => void
}

function toBuffer(sheets: SheetDef[], opts: { hidden?: number[]; date1904?: boolean; bookType?: XLSX.BookType } = {}): ArrayBuffer {
  const wb = XLSX.utils.book_new()
  for (const def of sheets) {
    const ws = XLSX.utils.aoa_to_sheet(def.aoa)
    def.tweak?.(ws)
    XLSX.utils.book_append_sheet(wb, ws, def.name)
  }
  wb.Workbook = {
    Sheets: sheets.map((_, i) => ({ Hidden: opts.hidden?.includes(i) ? 1 : 0 })),
    ...(opts.date1904 ? { WBProps: { date1904: true } } : {}),
  }
  const out = XLSX.write(wb, { type: 'array', bookType: opts.bookType ?? 'xlsx' }) as ArrayBuffer | Uint8Array
  const u8 = out instanceof Uint8Array ? out : new Uint8Array(out)
  return u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength) as ArrayBuffer
}

const codes = (r: { diagnostics: { code: string }[] }) => r.diagnostics.map((d) => d.code)

/** Header plus n samples at 100 Hz: 8 N between 1 s and 3 s. */
function burn(n = 501): Cell[][] {
  const rows: Cell[][] = [['Time (s)', 'Thrust (N)']]
  for (let i = 0; i < n; i++) rows.push([i / 100, i >= 100 && i < 300 ? 8 : 0])
  return rows
}

function ok(r: ReturnType<typeof readExcel>) {
  if (!r.ok) throw new Error('expected ok, got ' + codes(r).join())
  return r
}

describe('readExcel: basic sheets', () => {
  it('reads a simple sheet with no messages', () => {
    const r = ok(readExcel(toBuffer([{ name: 'Data', aoa: burn() }]), 'a.xlsx'))
    expect(r.table[0]).toEqual(['Time (s)', 'Thrust (N)'])
    expect(r.table.length).toBe(502)
    expect(r.table[2]).toEqual(['0.01', '0'])
    expect(r.table[150]).toEqual(['1.49', '8'])
    expect(r.diagnostics).toEqual([])
    expect(r.sheets).toHaveLength(1)
    expect(r.selected).toBe(0)
  })

  it('reads the older .xls format too', () => {
    const r = ok(readExcel(toBuffer([{ name: 'Data', aoa: burn(50) }], { bookType: 'biff8' }), 'a.xls'))
    expect(r.table.length).toBe(51)
  })

  it('reads a wide layout (variables in rows) and turns it on its side', () => {
    const t: Cell[] = ['Time (s)']
    const f: Cell[] = ['Thrust (N)']
    for (let i = 0; i < 12; i++) {
      t.push(i / 10)
      f.push(i >= 3 && i < 8 ? 5 : 0)
    }
    const r = ok(readExcel(toBuffer([{ name: 'Wide', aoa: [t, f] }]), 'w.xlsx'))
    expect(r.table[0]).toEqual(['Time (s)', 'Thrust (N)'])
    expect(r.table.length).toBe(13)
    expect(codes(r)).toContain('TEXT_LAYOUT_TRANSPOSED')
  })

  it('skips blank rows around the table and a title above it', () => {
    const aoa: Cell[][] = [['Static fire 12'], [null], ...burn(60), [null], [null]]
    const r = ok(readExcel(toBuffer([{ name: 'Data', aoa }]), 'a.xlsx'))
    expect(r.table[0]).toEqual(['Time (s)', 'Thrust (N)'])
    expect(r.table.length).toBe(61)
    expect(codes(r)).toContain('TEXT_LINES_SKIPPED')
  })

  it('reads blank cells as blank, never as zero', () => {
    const aoa = burn(60)
    aoa[10] = [0.09, null]
    const r = ok(readExcel(toBuffer([{ name: 'Data', aoa }]), 'a.xlsx'))
    expect(r.table[10]).toEqual(['0.09', ''])
  })
})

describe('readExcel: sheets', () => {
  const two = (): SheetDef[] => [
    { name: 'Summary', aoa: [['Item', 'Value'], ['Peak', 8], ['Impulse', 16], ['Burn', 2]] },
    { name: 'Data', aoa: burn() },
  ]

  it('opens the sheet with the most numbers and says so', () => {
    const r = ok(readExcel(toBuffer(two()), 'a.xlsx'))
    expect(r.selected).toBe(1)
    expect(r.sheets.map((s) => s.name)).toEqual(['Summary', 'Data'])
    expect(r.table.length).toBe(502)
    expect(codes(r)).toContain('EXCEL_SHEET_AUTOSELECTED')
  })

  it('opens the sheet the user chooses, without the automatic notice', () => {
    const r = ok(readExcel(toBuffer(two()), 'a.xlsx', 0))
    expect(r.selected).toBe(0)
    expect(r.table[0]).toEqual(['Item', 'Value'])
    expect(codes(r)).not.toContain('EXCEL_SHEET_AUTOSELECTED')
  })

  it('does not open hidden sheets automatically, but mentions them', () => {
    const sheets: SheetDef[] = [
      { name: 'Visible', aoa: burn(100) },
      { name: 'Hidden', aoa: burn(500) },
    ]
    const r = ok(readExcel(toBuffer(sheets, { hidden: [1] }), 'a.xlsx'))
    expect(r.selected).toBe(0)
    expect(r.sheets[1].hidden).toBe(true)
    expect(codes(r)).toContain('EXCEL_HIDDEN_SHEETS_SKIPPED')
    // The user can still pick it.
    expect(ok(readExcel(toBuffer(sheets, { hidden: [1] }), 'a.xlsx', 1)).selected).toBe(1)
  })

  it('opens a hidden sheet when it is the only one with data', () => {
    const sheets: SheetDef[] = [
      { name: 'Empty', aoa: [['nothing here']] },
      { name: 'Hidden', aoa: burn(100) },
    ]
    expect(ok(readExcel(toBuffer(sheets, { hidden: [1] }), 'a.xlsx')).selected).toBe(1)
  })

  it('reports a sheet that has no table', () => {
    const r = readExcel(toBuffer([{ name: 'Words', aoa: [['hello', 'world'], ['a', 'b']] }]), 'a.xlsx')
    expect(r.ok).toBe(false)
    expect(codes(r)).toContain('EXCEL_SHEET_EMPTY')
  })
})

describe('readExcel: special cells', () => {
  it('copies a merged first-row label across the cells it covers', () => {
    const aoa: Cell[][] = [['Motor test', null], ...burn(60)]
    const r = ok(
      readExcel(
        toBuffer([{ name: 'Data', aoa, tweak: (ws) => { ws['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 1 } }] } }]),
        'a.xlsx',
      ),
    )
    expect(codes(r)).toContain('EXCEL_MERGED_HEADER')
    expect(r.table[0]).toEqual(['Time (s)', 'Thrust (N)'])
  })

  it('reads error cells as blank and counts them', () => {
    const aoa = burn(60)
    const r = ok(
      readExcel(
        toBuffer([
          {
            name: 'Data',
            aoa,
            tweak: (ws) => {
              ws['B5'] = { t: 'e', v: 7, w: '#DIV/0!' }
              ws['B9'] = { t: 'e', v: 42, w: '#N/A' }
            },
          },
        ]),
        'a.xlsx',
      ),
    )
    const warning = r.diagnostics.find((d) => d.code === 'EXCEL_FORMULA_ERRORS')
    expect(warning?.severity).toBe('warning')
    expect(r.table[4][1]).toBe('')
    expect(r.table[8][1]).toBe('')
  })

  it('mentions macros for .xlsm files but reads the data', () => {
    const r = ok(readExcel(toBuffer([{ name: 'Data', aoa: burn(60) }]), 'run.xlsm'))
    expect(codes(r)).toContain('EXCEL_MACROS_IGNORED')
    expect(r.table.length).toBe(61)
  })
})

describe('readExcel: Excel time columns', () => {
  /** 5 s at 100 Hz as clock times starting at 08:30, formatted like Excel's hh:mm:ss.000. */
  function timeSheet(format: string): SheetDef {
    const aoa: Cell[][] = [['Time', 'Thrust (N)']]
    for (let i = 0; i < 501; i++) aoa.push([(8.5 * 3600 + i / 100) / 86400, i >= 100 && i < 300 ? 8 : 0])
    return {
      name: 'Data',
      aoa,
      tweak: (ws) => {
        for (let r = 2; r <= 502; r++) ws[`A${r}`].z = format
      },
    }
  }

  function seconds(buffer: ArrayBuffer) {
    const r = ok(readExcel(buffer, 'a.xlsx'))
    const { headers, columns } = prepareColumns(r.table)
    const profiles = columns.map((c, i) => profileColumn(i, headers[i], c))
    const s = suggestMapping(headers, profiles)
    const built = buildSeries(columns, s.mapping)
    return { r, mode: s.mapping.timeMode, built }
  }

  it('turns time-of-day cells into seconds', () => {
    const { r, mode, built } = seconds(toBuffer([timeSheet('hh:mm:ss.000')]))
    expect(codes(r)).toContain('EXCEL_DATES_AS_SERIAL')
    expect(mode).toBe('excelDays')
    if (!built.ok) throw new Error('mapping failed: ' + codes(built).join())
    expect(built.report.durationSeconds).toBeCloseTo(5, 2)
    expect(built.report.sampleRateHz).toBeCloseTo(100, 0)
  })

  it('gives the same seconds in the 1904 date system', () => {
    const { built } = seconds(toBuffer([timeSheet('hh:mm:ss.000')], { date1904: true }))
    if (!built.ok) throw new Error('mapping failed')
    expect(built.report.durationSeconds).toBeCloseTo(5, 2)
  })

  it('turns full date-time cells into seconds', () => {
    const sheet = timeSheet('yyyy-mm-dd hh:mm:ss.000')
    for (let r = 1; r < sheet.aoa.length; r++) sheet.aoa[r][0] = 44400 + (sheet.aoa[r][0] as number)
    const { mode, built } = seconds(toBuffer([sheet]))
    expect(mode).toBe('excelDays')
    if (!built.ok) throw new Error('mapping failed')
    expect(built.report.durationSeconds).toBeCloseTo(5, 2)
  })
})

describe('readExcel: bad files', () => {
  it('refuses files over the size limit before parsing', () => {
    const r = readExcel(new ArrayBuffer(EXCEL_MAX_BYTES + 1), 'big.xlsx')
    expect(r.ok).toBe(false)
    expect(codes(r)).toEqual(['FILE_TOO_LARGE'])
  })

  it('reports a damaged workbook', () => {
    const good = new Uint8Array(toBuffer([{ name: 'Data', aoa: burn(60) }]))
    const r = readExcel(good.slice(0, 120).buffer, 'broken.xlsx')
    expect(r.ok).toBe(false)
    expect(codes(r).length).toBeGreaterThan(0)
  })

  it('tells a password problem from general damage', () => {
    expect(failureDiagnostic(new Error('File is password-protected'), 'a.xlsx').code).toBe('FILE_ENCRYPTED')
    expect(failureDiagnostic(new Error('Encrypted package'), 'a.xlsx').code).toBe('FILE_ENCRYPTED')
    expect(failureDiagnostic(new Error('Bad compressed size'), 'a.xlsx').code).toBe('FILE_CORRUPT_WORKBOOK')
    expect(failureDiagnostic('weird', 'a.xlsx').code).toBe('FILE_CORRUPT_WORKBOOK')
  })
})

describe('readExcel: large sheets', () => {
  it('reads 100,000 rows quickly', () => {
    const buffer = toBuffer([{ name: 'Data', aoa: burn(100000) }])
    const start = Date.now()
    const r = ok(readExcel(buffer, 'big.xlsx'))
    expect(Date.now() - start).toBeLessThan(3000)
    expect(r.table.length).toBe(100001)
  })
})
