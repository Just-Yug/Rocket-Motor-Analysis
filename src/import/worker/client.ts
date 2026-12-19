import { parseBuffer } from './parseCore'
import type { ParseKind, ParseResult, WorkerReply, WorkerRequest } from './parseCore'

/**
 * Reads a file's bytes into a table in a background worker, so the page stays responsive.
 * Falls back to doing the work on the page itself when workers are unavailable or fail
 * to start. The returned handle can cancel the work.
 */

export type ParsedFile = ({ cancelled: false } & ParseResult) | { cancelled: true }

export interface ParseHandle {
  promise: Promise<ParsedFile>
  cancel: () => void
}

export function parseFile(kind: ParseKind, buffer: ArrayBuffer, name: string): ParseHandle {
  let cancelled = false
  let worker: Worker | null = null
  let resolveOuter: (value: ParsedFile) => void = () => {}

  const promise = new Promise<ParsedFile>((resolve, reject) => {
    resolveOuter = resolve

    // On the page itself, after a tick so that the progress display can be drawn first.
    const runHere = () => {
      setTimeout(() => {
        if (cancelled) return
        try {
          resolve({ cancelled: false, ...parseBuffer(kind, buffer, name) })
        } catch (err) {
          reject(err)
        }
      }, 0)
    }

    if (typeof Worker === 'undefined') {
      runHere()
      return
    }

    try {
      worker = new Worker(new URL('./parse.worker.ts', import.meta.url), { type: 'module' })
    } catch {
      runHere()
      return
    }

    worker.onmessage = (event: MessageEvent<WorkerReply>) => {
      worker?.terminate()
      worker = null
      if (cancelled) return
      const reply = event.data
      if (reply.type === 'result') resolve({ cancelled: false, ...reply.result })
      else reject(new Error(reply.message))
    }
    worker.onerror = () => {
      // The worker could not start or crashed: do the work here instead.
      worker?.terminate()
      worker = null
      if (!cancelled) runHere()
    }
    const request: WorkerRequest = { id: 1, kind, name, buffer }
    worker.postMessage(request)
  })

  const cancel = () => {
    cancelled = true
    if (worker) {
      worker.terminate()
      worker = null
    }
    resolveOuter({ cancelled: true })
  }

  return { promise, cancel }
}
