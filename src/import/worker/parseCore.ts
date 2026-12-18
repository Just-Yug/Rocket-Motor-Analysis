import { readExcel } from '../excel/readExcel'
import type { ReadExcelResult } from '../excel/readExcel'
import { readText } from '../text/readText'
import type { ReadTextResult } from '../text/readText'

/**
 * Turns the bytes of a file into a table. The same function runs inside the background
 * worker and, where workers are not available (older browsers, tests), on the page itself.
 */

export type ParseKind = 'text' | 'excel'

export type ParseResult =
  | { kind: 'text'; result: ReadTextResult }
  | { kind: 'excel'; result: ReadExcelResult }

export function parseBuffer(kind: ParseKind, buffer: ArrayBuffer, name: string): ParseResult {
  return kind === 'excel'
    ? { kind: 'excel', result: readExcel(buffer, name) }
    : { kind: 'text', result: readText(new Uint8Array(buffer), name) }
}

/** Messages between the page and the worker. */
export interface WorkerRequest {
  id: number
  kind: ParseKind
  name: string
  buffer: ArrayBuffer
}

export type WorkerReply =
  | { type: 'result'; id: number; result: ParseResult }
  | { type: 'error'; id: number; message: string }
