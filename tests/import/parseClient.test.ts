import { describe, it, expect } from 'vitest'
import * as XLSX from 'xlsx'
import { parseFile } from '../../src/import/worker/client'
import { parseBuffer } from '../../src/import/worker/parseCore'
import { prepareColumns } from '../../src/import/core/prepareColumns'
import { profileColumn } from '../../src/import/core/columnStats'
import { suggestMapping } from '../../src/import/core/suggestMapping'
import { buildSeries } from '../../src/import/core/buildTest'
import { analyzeTest } from '../../src/utils'

// Node has no Worker, so these tests cover the "do it on the page" path that the client
// falls back to; the worker itself runs the same parseBuffer function.

const bytes = (s: string) => new TextEncoder().encode(s)
const toBuffer = (u8: Uint8Array) => u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength) as ArrayBuffer

describe('parseBuffer / parseFile', () => {
  it('reads a text file', async () => {
    const buffer = toBuffer(bytes('time,thrust\n0,0\n1,5\n2,0\n3,0\n'))
    const parsed = await parseFile('text', buffer, 'a.csv').promise
    expect(parsed.cancelled).toBe(false)
    if (parsed.cancelled || parsed.kind !== 'text') throw new Error('expected a text result')
    expect(parsed.result.ok).toBe(true)
    if (parsed.result.ok) expect(parsed.result.table[0]).toEqual(['time', 'thrust'])
  })

  it('reads an Excel file', async () => {
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['t', 'F'], [0, 0], [1, 5], [2, 0], [3, 1]]), 'Data')
    const out = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer | Uint8Array
    const buffer = out instanceof Uint8Array ? toBuffer(out) : out
    const parsed = await parseFile('excel', buffer, 'a.xlsx').promise
    if (parsed.cancelled || parsed.kind !== 'excel') throw new Error('expected an Excel result')
    expect(parsed.result.ok).toBe(true)
  })

  it('gives the same table as calling the reader directly', async () => {
    const buffer = toBuffer(bytes('time;thrust\n0;0\n1;5\n2;0\n3;0\n'))
    const direct = parseBuffer('text', buffer, 'a.csv')
    const viaClient = await parseFile('text', buffer, 'a.csv').promise
    if (viaClient.cancelled) throw new Error('unexpected cancel')
    expect(viaClient.result).toEqual(direct.result)
  })

  it('can be cancelled before it finishes', async () => {
    const buffer = toBuffer(bytes('time,thrust\n0,0\n1,5\n2,0\n3,0\n'))
    const handle = parseFile('text', buffer, 'a.csv')
    handle.cancel()
    expect(await handle.promise).toEqual({ cancelled: true })
  })

  it('passes on an unexpected failure', async () => {
    await expect(parseFile('excel', null as unknown as ArrayBuffer, 'a.xlsx').promise).rejects.toBeTruthy()
  })
})

describe('a 300,000-row recording', () => {
  it('goes from file bytes to metrics in a few seconds', async () => {
    const lines = ['time,thrust']
    for (let i = 0; i < 300_000; i++) {
      const on = i >= 1000 && i < 29_000
      lines.push(`${(i / 1000).toFixed(3)},${on ? (6 + 0.09 * Math.sin(i)).toFixed(4) : 0}`)
    }
    const buffer = toBuffer(bytes(lines.join('\n')))
    const start = Date.now()
    const parsed = await parseFile('text', buffer, 'big.csv').promise
    if (parsed.cancelled || parsed.kind !== 'text' || !parsed.result.ok) throw new Error('read failed')
    const { headers, columns } = prepareColumns(parsed.result.table)
    const profiles = columns.map((c, i) => profileColumn(i, headers[i], c))
    const built = buildSeries(columns, suggestMapping(headers, profiles).mapping)
    if (!built.ok) throw new Error('mapping failed')
    const analysis = analyzeTest({ time: built.time, thrust: built.thrust, trimRange: null })
    const seconds = (Date.now() - start) / 1000
    expect(built.time.length).toBe(300_000)
    expect(analysis.metrics?.motorClassification).toBe('H')
    // Generous limit: the same work takes about 2 s here and CI machines are slower.
    expect(seconds).toBeLessThan(10)
  })
})
