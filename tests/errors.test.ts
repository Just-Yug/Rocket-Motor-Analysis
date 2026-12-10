import { describe, it, expect } from 'vitest'
import {
  hasBlockingError,
  listDiagnosticCodes,
  makeDiagnostic,
  toDiagnostic,
} from '../src/shared/errors'

describe('makeDiagnostic', () => {
  it('fills placeholders from params', () => {
    const d = makeDiagnostic('FILES_EXTRA_IGNORED', { count: 3, name: 'a.csv' })
    expect(d.code).toBe('FILES_EXTRA_IGNORED')
    expect(d.severity).toBe('warning')
    expect(d.message).toContain('3 files')
    expect(d.message).toContain('a.csv')
  })

  it('fills placeholders in the hint as well as the message', () => {
    const d = makeDiagnostic('MAP_SAME_SOURCE', { kind: 'column' })
    expect(d.message).toContain('column')
    expect(d.hint).toContain('column')
  })

  it('leaves a placeholder visible when its param is missing', () => {
    const d = makeDiagnostic('FILE_EMPTY')
    expect(d.message).toContain('{name}')
  })

  it('carries location and details through', () => {
    const d = makeDiagnostic('FILE_EMPTY', { name: 'x.csv' }, { location: 'row 3', details: 'abc' })
    expect(d.location).toBe('row 3')
    expect(d.details).toBe('abc')
  })
})

describe('toDiagnostic', () => {
  it('turns a RangeError into the "too large" message', () => {
    const d = toDiagnostic(new RangeError('Maximum call stack size exceeded'))
    expect(d.code).toBe('APP_DATA_TOO_LARGE')
    expect(d.severity).toBe('error')
  })

  it('uses the fallback code for other errors and keeps the technical detail', () => {
    const d = toDiagnostic(new Error('boom'), 'FILE_PARSE_FAILED', { name: 'x.csv' })
    expect(d.code).toBe('FILE_PARSE_FAILED')
    expect(d.details).toContain('boom')
  })

  it('handles thrown values that are not Error objects', () => {
    const d = toDiagnostic('plain text')
    expect(d.code).toBe('APP_UNEXPECTED')
    expect(d.details).toBe('plain text')
  })
})

describe('hasBlockingError', () => {
  it('is true only when an error-level message is present', () => {
    const warning = makeDiagnostic('FILE_DUPLICATE_NAME', { name: 'a.csv' })
    const error = makeDiagnostic('FILE_EMPTY', { name: 'a.csv' })
    expect(hasBlockingError([warning])).toBe(false)
    expect(hasBlockingError([warning, error])).toBe(true)
    expect(hasBlockingError([])).toBe(false)
  })
})

describe('catalogue', () => {
  it('gives every entry a title and a message', () => {
    for (const code of listDiagnosticCodes()) {
      // Any placeholder a message uses is answered with 'x'.
      const anything = new Proxy({}, { has: () => true, get: () => 'x' }) as Record<string, string>
      const d = makeDiagnostic(code, anything)
      expect(d.title.length, code).toBeGreaterThan(0)
      expect(d.message.length, code).toBeGreaterThan(0)
      expect(d.message, code).not.toMatch(/\{\w+\}/)
      expect(d.title, code).not.toMatch(/\{\w+\}/)
    }
  })
})
