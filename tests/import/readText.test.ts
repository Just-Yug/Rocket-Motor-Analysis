import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { readText } from '../../src/import/text/readText'
import type { ReadTextResult } from '../../src/import/text/readText'

const fixture = (name: string) =>
  new Uint8Array(readFileSync(new URL(`../fixtures/text/${name}`, import.meta.url)))
const codes = (r: ReadTextResult) => r.diagnostics.map((d) => d.code)

function ok(r: ReadTextResult) {
  if (!r.ok) throw new Error('expected a table but got: ' + codes(r).join(', '))
  return r
}

describe('readText: ordinary and regional layouts', () => {
  it('reads a plain comma-separated file with no messages', () => {
    const r = ok(readText(fixture('comma-basic.csv'), 'comma-basic.csv'))
    expect(r.table[0]).toEqual(['time', 'thrust'])
    expect(r.table[1]).toEqual(['0.00', '0.0'])
    expect(r.info).toMatchObject({ delimiter: ',', decimal: '.', orientation: 'long', headerFound: true, rowCount: 5, columnCount: 2 })
    expect(r.diagnostics).toEqual([])
  })

  it('reads semicolons with decimal commas and converts the numbers', () => {
    const r = ok(readText(fixture('semicolon-decimal-comma.csv'), 'de.csv'))
    expect(r.table[0]).toEqual(['Zeit (s)', 'Schub (N)'])
    expect(r.table[2]).toEqual(['0.01', '1.5'])
    expect(r.table[3]).toEqual(['0.02', '8.0'])
    expect(r.info).toMatchObject({ delimiter: ';', decimal: ',' })
    expect(codes(r)).toContain('TEXT_DECIMAL_COMMA')
  })

  it('reads a tab-delimited file with a block of notes above the header', () => {
    const r = ok(readText(fixture('tab-metadata-header.txt'), 'hmc.txt'))
    expect(r.table[0]).toEqual(['Time (s)', 'Force (N)'])
    expect(r.info).toMatchObject({ delimiter: '\t', rowCount: 5, skippedLines: 4 })
    expect(codes(r)).toContain('TEXT_LINES_SKIPPED')
  })

  it('reads quoted numbers and removes thousands separators', () => {
    const r = ok(readText(fixture('quoted-thousands.csv'), 'q.csv'))
    expect(r.table[0]).toEqual(['time', 'thrust'])
    expect(r.table.slice(1).map((row) => row[1])).toEqual(['1234.5', '2345.6', '3456.7'])
  })

  it('skips comment and metadata lines above the header', () => {
    const r = ok(readText(fixture('metadata-comments.csv'), 'm.csv'))
    expect(r.table[0]).toEqual(['time', 'thrust'])
    expect(r.info).toMatchObject({ rowCount: 5, skippedLines: 4 })
  })

  it('merges a units row into the column names', () => {
    const r = ok(readText(fixture('units-row.csv'), 'u.csv'))
    expect(r.table[0]).toEqual(['time (s)', 'thrust (N)'])
    expect(r.info).toMatchObject({ unitsFound: true, rowCount: 4 })
  })

  it('invents column names when there is no header', () => {
    const r = ok(readText(fixture('headerless-two-columns.csv'), 'h.csv'))
    expect(r.table[0]).toEqual(['Column 1', 'Column 2'])
    expect(r.info).toMatchObject({ headerFound: false, rowCount: 5 })
    expect(codes(r)).toContain('TEXT_HEADER_ASSUMED')
  })

  it('reads whitespace-separated numbers', () => {
    const r = ok(readText(fixture('space-delimited.dat'), 's.dat'))
    expect(r.info).toMatchObject({ delimiter: ' ', rowCount: 5 })
    expect(r.table[3]).toEqual(['0.02', '8.0'])
  })

  it('uses a "# name name" comment line as the header (numpy style)', () => {
    const r = ok(readText(fixture('numpy-comment-header.txt'), 'n.txt'))
    expect(r.table[0]).toEqual(['time', 'thrust'])
    expect(r.info).toMatchObject({ headerFound: true, rowCount: 4, skippedLines: 0 })
  })

  it('ignores a lone sample-rate line above two-column data', () => {
    const r = ok(readText(fixture('exrockets-like.txt'), 'x.txt'))
    expect(r.info).toMatchObject({ delimiter: ';', rowCount: 4, skippedLines: 3, headerFound: false })
    expect(r.table[1]).toEqual(['1.2', '3.4'])
  })

  it('keeps timestamp text untouched and keeps blank cells blank', () => {
    const r = ok(readText(fixture('stft-like.csv'), 'stft.csv'))
    expect(r.table[0]).toEqual(['time', 'ton', 'thrust', 'mfr', 'vl', 'anomaly_code'])
    expect(r.info).toMatchObject({ rowCount: 5, columnCount: 6 })
    expect(r.table[1][0]).toBe('2021-08-22 08:00:00.000')
    expect(r.table[1][5]).toBe('')
    expect(r.table[4][2]).toBe('5.800')
  })

  it('leaves sentinel text such as nan and ovf alone', () => {
    const r = ok(readText(fixture('nan-sentinels.csv'), 'nan.csv'))
    expect(r.table.slice(1).map((row) => row[1])).toEqual(['0.0', 'nan', '8.5', 'ovf', '--', '3.0'])
  })
})

describe('readText: wide layouts', () => {
  it('turns a file with one variable per row on its side', () => {
    const r = ok(readText(fixture('wide-no-labels.csv'), 'w.csv'))
    expect(r.info).toMatchObject({ orientation: 'wide', rowCount: 12, columnCount: 2, headerFound: false })
    expect(r.table[0]).toEqual(['Column 1', 'Column 2'])
    expect(r.table[1]).toEqual(['0.4855', '0.01'])
    // repeated timestamps are kept exactly as they were
    expect(r.table[2][0]).toBe('0.4955')
    expect(r.table[3][0]).toBe('0.4955')
    expect(codes(r)).toContain('TEXT_LAYOUT_TRANSPOSED')
  })

  it('uses leading labels as column names', () => {
    const r = ok(readText(fixture('wide-with-labels.csv'), 'wl.csv'))
    expect(r.table[0]).toEqual(['Time', 'Thrust'])
    expect(r.info.rowCount).toBe(9)
    expect(r.table[3]).toEqual(['0.2', '9'])
  })
})

describe('readText: warnings', () => {
  it('warns when the file holds more than one block of data and uses the longest', () => {
    const r = ok(readText(fixture('multiple-blocks.csv'), 'mb.csv'))
    expect(codes(r)).toContain('TEXT_MULTIPLE_BLOCKS')
    expect(r.info.rowCount).toBe(5)
  })

  it('warns about rows with a different number of values', () => {
    const r = ok(readText(fixture('ragged.csv'), 'r.csv'))
    expect(codes(r)).toContain('TEXT_RAGGED_ROWS')
    expect(r.info.rowCount).toBe(5)
  })
})

describe('readText: files that cannot be read', () => {
  it.each([
    ['no-table.txt', 'TEXT_NO_TABLE'],
    ['unclosed-quote.csv', 'TEXT_UNCLOSED_QUOTE'],
    ['one-row.csv', 'TEXT_TOO_FEW_ROWS'],
  ])('%s gives %s', (file, code) => {
    const r = readText(fixture(file), file)
    expect(r.ok).toBe(false)
    expect(codes(r)).toEqual([code])
  })

  it('says where an unclosed quote starts', () => {
    const r = readText(fixture('unclosed-quote.csv'), 'u.csv')
    expect(r.diagnostics[0].location).toBe('line 2')
  })

  it('rejects an empty file and binary data', () => {
    expect(codes(readText(new TextEncoder().encode('  \n \n'), 'e.csv'))).toEqual(['FILE_EMPTY'])
    expect(codes(readText(new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0, 0, 0, 1, 0xff, 0, 2, 0, 0x13, 0]), 'b.csv'))).toEqual(['FILE_NOT_TEXT'])
  })
})

describe('readText: encodings and line endings', () => {
  const plain = readFileSync(new URL('../fixtures/text/comma-basic.csv', import.meta.url), 'utf8')

  it('reads a UTF-8 file with a byte-order mark', () => {
    const bytes = new Uint8Array(Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(plain)]))
    const r = ok(readText(bytes, 'bom.csv'))
    expect(r.table[0]).toEqual(['time', 'thrust'])
  })

  it('reads UTF-16 text', () => {
    const r = ok(readText(new Uint8Array(Buffer.from('\uFEFF' + plain, 'utf16le')), 'u16.csv'))
    expect(r.table[0]).toEqual(['time', 'thrust'])
    expect(r.info.rowCount).toBe(5)
  })

  it('reads Windows-1252 text and says it guessed the encoding', () => {
    const text = 'Zeit (\u00B5s);Kraft\n0,0;1,5\n1,0;2,5\n2,0;3,5\n'
    const r = ok(readText(new Uint8Array(Buffer.from(text, 'latin1')), 'win.csv'))
    expect(r.table[0][0]).toBe('Zeit (\u00B5s)')
    expect(codes(r)).toContain('FILE_ENCODING_FALLBACK')
  })

  it('reads old Mac and Windows line endings', () => {
    for (const eol of ['\r', '\r\n']) {
      const r = ok(readText(new TextEncoder().encode(plain.replace(/\n/g, eol)), 'eol.csv'))
      expect(r.info.rowCount).toBe(5)
    }
  })

  it('honours an Excel "sep=" line', () => {
    const r = ok(readText(new TextEncoder().encode('sep=;\na;b\n1;2\n3;4\n5;6\n'), 'sep.csv'))
    expect(r.table[0]).toEqual(['a', 'b'])
    expect(r.info.delimiter).toBe(';')
  })
})

describe('readText: size', () => {
  it('reads 200,000 rows quickly', () => {
    const lines = ['time,thrust']
    for (let i = 0; i < 200_000; i++) lines.push(`${(i / 1000).toFixed(3)},${(i % 7).toFixed(2)}`)
    const started = Date.now()
    const r = ok(readText(new TextEncoder().encode(lines.join('\n')), 'big.csv'))
    expect(r.info.rowCount).toBe(200_000)
    expect(Date.now() - started).toBeLessThan(10_000)
  }, 30_000)
})
