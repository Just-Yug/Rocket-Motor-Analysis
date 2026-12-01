/**
 * Turns the raw bytes of a text file into a string. Handles UTF-8, UTF-16 (with or
 * without a byte-order mark) and falls back to Windows-1252 for older Western European
 * files. Returns null when the bytes are binary data rather than text.
 */

export type Encoding = 'utf-8' | 'utf-16le' | 'utf-16be' | 'windows-1252'

export interface DecodeResult {
  text: string
  encoding: Encoding
  /** True when the bytes were not valid UTF-8 and were read as Windows-1252 instead. */
  usedFallback: boolean
}

const SAMPLE_BYTES = 4096

function looksBinary(text: string): boolean {
  const n = Math.min(text.length, SAMPLE_BYTES)
  if (n === 0) return false
  let control = 0
  for (let i = 0; i < n; i++) {
    const c = text.charCodeAt(i)
    // Tab, line feed and carriage return are normal; other control characters are not.
    if (c < 32 && c !== 9 && c !== 10 && c !== 13) control++
  }
  return control / n > 0.02
}

// UTF-16 text with no byte-order mark: ASCII characters show up as a zero byte at every
// second position.
function guessUtf16WithoutBom(bytes: Uint8Array): 'utf-16le' | 'utf-16be' | null {
  const n = Math.min(bytes.length, SAMPLE_BYTES) & ~1
  const pairs = n / 2
  if (pairs < 4) return null
  let evenZeros = 0
  let oddZeros = 0
  for (let i = 0; i < n; i += 2) {
    if (bytes[i] === 0) evenZeros++
    if (bytes[i + 1] === 0) oddZeros++
  }
  if (oddZeros / pairs > 0.3 && evenZeros / pairs < 0.05) return 'utf-16le'
  if (evenZeros / pairs > 0.3 && oddZeros / pairs < 0.05) return 'utf-16be'
  return null
}

function finish(text: string, encoding: Encoding, usedFallback: boolean): DecodeResult | null {
  const clean = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text
  if (looksBinary(clean)) return null
  return { text: clean, encoding, usedFallback }
}

export function decodeBytes(bytes: Uint8Array): DecodeResult | null {
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return finish(new TextDecoder('utf-8').decode(bytes.subarray(3)), 'utf-8', false)
  }
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    return finish(new TextDecoder('utf-16le').decode(bytes.subarray(2)), 'utf-16le', false)
  }
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    return finish(new TextDecoder('utf-16be').decode(bytes.subarray(2)), 'utf-16be', false)
  }

  const utf16 = guessUtf16WithoutBom(bytes)
  if (utf16) return finish(new TextDecoder(utf16).decode(bytes), utf16, false)

  if (bytes.subarray(0, SAMPLE_BYTES).indexOf(0) !== -1) return null // NUL byte: binary data

  try {
    return finish(new TextDecoder('utf-8', { fatal: true }).decode(bytes), 'utf-8', false)
  } catch {
    return finish(new TextDecoder('windows-1252').decode(bytes), 'windows-1252', true)
  }
}
