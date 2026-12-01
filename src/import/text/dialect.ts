import { isNumeric } from '../core/numbers'
import { tokenize } from './tokenize'
import type { Delimiter } from './tokenize'

/**
 * Works out how a text file is laid out: which lines are comments, and which character
 * separates the columns.
 */

const COMMENT_PREFIXES = ['#', '//', '%', "'"]
// Tried in this order; on a tie the earlier one wins.
const CANDIDATES: Delimiter[] = ['\t', ';', ',', '|', ' ']

function isDelimiter(c: string): c is Delimiter {
  return (CANDIDATES as string[]).includes(c)
}

export function splitLines(text: string): string[] {
  return text.split(/\r\n|\n|\r/)
}

export interface Stripped {
  text: string
  /** Comment lines (and an Excel "sep=" line) that were removed. */
  skipped: number
  /** Delimiter given by an Excel "sep=;" first line, if any. */
  sepHint: Delimiter | null
  /**
   * The last comment line above the first real line, without its prefix. Tools such as
   * numpy write column names this way ("# time thrust").
   */
  topComment: string | null
}

export function stripCommentLines(text: string): Stripped {
  const lines = splitLines(text)
  const kept: string[] = []
  let skipped = 0
  let sepHint: Delimiter | null = null
  let topComment: string | null = null
  let sawContent = false

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    if (i === 0) {
      const m = /^sep=(.)\s*$/i.exec(line)
      if (m) {
        if (isDelimiter(m[1])) sepHint = m[1]
        skipped++
        continue
      }
    }
    const t = line.trimStart()
    const prefix = COMMENT_PREFIXES.find((p) => t.startsWith(p))
    if (prefix) {
      skipped++
      if (!sawContent) topComment = t.slice(prefix.length).trim()
      continue
    }
    if (t !== '') sawContent = true
    kept.push(line)
  }
  return { text: kept.join('\n'), skipped, sepHint, topComment }
}

function sampleLines(lines: string[], max: number): string[] {
  if (lines.length <= max) return lines
  const headCount = 20
  const out = lines.slice(0, headCount)
  const rest = max - headCount
  const stride = (lines.length - headCount) / rest
  for (let k = 0; k < rest; k++) out.push(lines[headCount + Math.floor(k * stride)])
  return out
}

// How well a tokenization looks like a real table: rows should have the same number of
// cells, and most cells should be numbers (with either decimal mark).
function scoreRows(rows: string[][]): number {
  if (rows.length === 0) return 0
  const freq = new Map<number, number>()
  for (const r of rows) freq.set(r.length, (freq.get(r.length) ?? 0) + 1)
  let modal = 0
  let modalCount = 0
  for (const [len, count] of freq) {
    if (count > modalCount) {
      modal = len
      modalCount = count
    }
  }
  if (modal < 2) return 0
  let numeric = 0
  let nonEmpty = 0
  for (const r of rows) {
    for (const c of r) {
      if (c === '') continue
      nonEmpty++
      if (isNumeric(c, '.') || isNumeric(c, ',')) numeric++
    }
  }
  const numericShare = nonEmpty === 0 ? 0 : numeric / nonEmpty
  return (modalCount / rows.length) * (0.2 + 0.8 * numericShare)
}

/** Returns the delimiter that best fits the text, or null for a single-column file. */
export function detectDelimiter(text: string): Delimiter | null {
  const lines = splitLines(text).filter((l) => l.trim() !== '')
  const sample = sampleLines(lines, 300).join('\n')
  let best: Delimiter | null = null
  let bestScore = 0
  for (const d of CANDIDATES) {
    const score = scoreRows(tokenize(sample, d).rows)
    if (score > bestScore) {
      best = d
      bestScore = score
    }
  }
  return best
}
