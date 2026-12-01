import { describe, it, expect } from 'vitest'
import { tokenize } from '../../src/import/text/tokenize'

describe('tokenize', () => {
  it('splits on the delimiter and trims cells', () => {
    expect(tokenize('a, b ,c\n1,2,3', ',').rows).toEqual([['a', 'b', 'c'], ['1', '2', '3']])
  })

  it('handles every line-ending style', () => {
    const expected = [['1', '2'], ['3', '4'], ['5', '6']]
    expect(tokenize('1,2\n3,4\n5,6', ',').rows).toEqual(expected)
    expect(tokenize('1,2\r\n3,4\r\n5,6', ',').rows).toEqual(expected)
    expect(tokenize('1,2\r3,4\r5,6', ',').rows).toEqual(expected)
  })

  it('skips blank lines', () => {
    expect(tokenize('1,2\n\n   \n3,4\n', ',').rows).toEqual([['1', '2'], ['3', '4']])
  })

  it('keeps empty cells', () => {
    expect(tokenize('1,,3\n,,', ',').rows).toEqual([['1', '', '3'], ['', '', '']])
  })

  it('understands quoted values, including delimiters and escaped quotes', () => {
    const r = tokenize('"a,b","he said ""hi""",3\n', ',')
    expect(r.rows).toEqual([['a,b', 'he said "hi"', '3']])
    expect(r.unclosedQuoteLine).toBeNull()
  })

  it('allows line breaks inside quotes', () => {
    expect(tokenize('"line one\nline two",2\n3,4', ',').rows).toEqual([['line one\nline two', '2'], ['3', '4']])
  })

  it('reports a quote that never closes, with its line number', () => {
    const r = tokenize('time,thrust\n"0.0,1\n0.1,2\n', ',')
    expect(r.unclosedQuoteLine).toBe(2)
  })

  it('treats a quote in the middle of a value as an ordinary character', () => {
    expect(tokenize('5" pipe,2', ',').rows).toEqual([['5" pipe', '2']])
  })

  it('splits on runs of whitespace when the delimiter is a space', () => {
    expect(tokenize('0.0   1.5\n0.1\t2.5', ' ').rows).toEqual([['0.0', '1.5'], ['0.1', '2.5']])
  })

  it('gives one cell per line when there is no delimiter', () => {
    expect(tokenize('1\n2\n3', null).rows).toEqual([['1'], ['2'], ['3']])
  })

  it('works with tabs, semicolons and pipes', () => {
    expect(tokenize('1\t2', '\t').rows).toEqual([['1', '2']])
    expect(tokenize('1;2', ';').rows).toEqual([['1', '2']])
    expect(tokenize('1|2', '|').rows).toEqual([['1', '2']])
  })
})
