// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { act } from 'react'

vi.mock('plotly.js-dist-min', () => {
  const fn = () => Promise.resolve()
  return { default: new Proxy({}, { get: () => fn }) }
})

// Wrap the real parser so one test can swap in a parse that never finishes.
vi.mock('../../src/import/worker/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/import/worker/client')>()
  return { ...actual, parseFile: vi.fn(actual.parseFile) }
})

import App from '../../src/App'
import { parseFile } from '../../src/import/worker/client'
import { MAX_FILE_BYTES, LARGE_FILE_BYTES } from '../../src/import/limits'

;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let container: HTMLDivElement
let root: Root
beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  act(() => root.render(<App />))
})
afterEach(() => {
  act(() => root.unmount())
  container.remove()
})

const wait = (ms = 80) =>
  act(async () => {
    await new Promise((r) => setTimeout(r, ms))
  })

function csv(): string {
  const rows = ['time,thrust']
  for (let i = 0; i <= 500; i++) rows.push(`${i / 100},${i >= 100 && i < 300 ? 8 : 0}`)
  return rows.join('\n')
}

/** A small file that claims to be `reportedSize` bytes. */
async function pickFile(name: string, reportedSize?: number) {
  const input = container.querySelector('input[type="file"]') as HTMLInputElement
  const file = new File([csv()], name, { type: 'text/csv' })
  if (reportedSize !== undefined) Object.defineProperty(file, 'size', { value: reportedSize })
  Object.defineProperty(input, 'files', { value: [file], configurable: true })
  await act(async () => {
    input.dispatchEvent(new Event('change', { bubbles: true }))
  })
  await wait()
}

const progress = () => container.querySelector('[role="progressbar"]')
const cancelButton = () =>
  Array.from(container.querySelectorAll('button')).find((b) => b.textContent === 'Cancel') as HTMLButtonElement | undefined

describe('large files', () => {
  it('refuses a file over the size limit before reading it', async () => {
    await pickFile('huge.csv', MAX_FILE_BYTES + 1)
    expect(container.textContent).toContain('File is too large')
    expect(progress()).toBeNull()
    expect(container.querySelector('.mapping-box')).toBeNull()
    expect(container.textContent).toContain('Drop CSV/Excel file here')
  })

  it('accepts a large file with a warning that stays visible in the wizard', async () => {
    await pickFile('big.csv', LARGE_FILE_BYTES + 1)
    expect(container.querySelector('.mapping-box')).not.toBeNull()
    expect(container.textContent).toContain('Large file')
    expect(progress()).toBeNull()
  })

  it('shows no warning for an ordinary file', async () => {
    await pickFile('small.csv')
    expect(container.querySelector('.mapping-box')).not.toBeNull()
    expect(container.textContent).not.toContain('Large file')
  })

  it('shows progress while the table is built, and Cancel stops it', async () => {
    const cancel = vi.fn()
    vi.mocked(parseFile).mockImplementationOnce(() => ({ promise: new Promise(() => {}), cancel }))
    await pickFile('slow.csv')
    const bar = progress()
    expect(bar).not.toBeNull()
    expect(bar?.getAttribute('aria-label')).toContain('slow.csv')
    expect(container.querySelector('.drop-zone')).toBeNull() // no second import while busy
    act(() => cancelButton()!.click())
    expect(cancel).toHaveBeenCalledTimes(1)
    expect(progress()).toBeNull()
    expect(container.textContent).toContain('Drop CSV/Excel file here')
    expect(container.querySelector('.mapping-box')).toBeNull()
  })

  it('reports a failure of the background parse instead of hanging', async () => {
    vi.mocked(parseFile).mockImplementationOnce(() => ({ promise: Promise.reject(new Error('boom')), cancel: () => {} }))
    await pickFile('bad.csv')
    expect(progress()).toBeNull()
    expect(container.querySelector('.diagnostics')).not.toBeNull()
    expect(container.textContent).toContain('Drop CSV/Excel file here')
  })
})
