import { parseBuffer } from './parseCore'
import type { WorkerReply, WorkerRequest } from './parseCore'

// Runs in a background thread so that reading a big file does not freeze the page.
const ctx = self as unknown as {
  postMessage(message: WorkerReply): void
  onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null
}

ctx.onmessage = (event) => {
  const { id, kind, name, buffer } = event.data
  try {
    ctx.postMessage({ type: 'result', id, result: parseBuffer(kind, buffer, name) })
  } catch (err) {
    ctx.postMessage({ type: 'error', id, message: err instanceof Error ? err.message : String(err) })
  }
}
