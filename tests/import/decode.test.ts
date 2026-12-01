import { describe, it, expect } from 'vitest'
import { decodeBytes } from '../../src/import/text/decode'

const bytes = (b: Buffer) => new Uint8Array(b)

describe('decodeBytes', () => {
  it('reads plain UTF-8', () => {
    const r = decodeBytes(bytes(Buffer.from('time,thrust\n0,0\n', 'utf8')))
    expect(r?.text).toBe('time,thrust\n0,0\n')
    expect(r?.encoding).toBe('utf-8')
    expect(r?.usedFallback).toBe(false)
  })

  it('removes a UTF-8 byte-order mark', () => {
    const r = decodeBytes(bytes(Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from('time,thrust', 'utf8')])))
    expect(r?.text).toBe('time,thrust')
  })

  it('reads UTF-16 little-endian with a BOM', () => {
    const r = decodeBytes(bytes(Buffer.from('\uFEFFtime,thrust\n0,0\n', 'utf16le')))
    expect(r?.text).toBe('time,thrust\n0,0\n')
    expect(r?.encoding).toBe('utf-16le')
  })

  it('reads UTF-16 big-endian with a BOM', () => {
    const le = Buffer.from('time,thrust\n0,0\n', 'utf16le')
    const be = Buffer.from(le)
    be.swap16()
    const r = decodeBytes(bytes(Buffer.concat([Buffer.from([0xfe, 0xff]), be])))
    expect(r?.text).toBe('time,thrust\n0,0\n')
    expect(r?.encoding).toBe('utf-16be')
  })

  it('recognises UTF-16 without a BOM', () => {
    const r = decodeBytes(bytes(Buffer.from('time,thrust\n0.0,0.1\n0.1,0.2\n', 'utf16le')))
    expect(r?.encoding).toBe('utf-16le')
    expect(r?.text).toContain('0.1,0.2')
  })

  it('falls back to Windows-1252 when the bytes are not valid UTF-8', () => {
    const r = decodeBytes(bytes(Buffer.from('Zeit (\u00B5s);Kraft\n1;2\n', 'latin1')))
    expect(r?.usedFallback).toBe(true)
    expect(r?.encoding).toBe('windows-1252')
    expect(r?.text).toContain('(\u00B5s)')
  })

  it('returns null for binary data', () => {
    const binary = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x00, 0x00, 0x00, 0x01, 0xff, 0x00, 0x02, 0x00, 0x13, 0x00])
    expect(decodeBytes(bytes(binary))).toBeNull()
  })

  it('handles an empty file', () => {
    expect(decodeBytes(new Uint8Array(0))?.text).toBe('')
  })
})
