// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { act } from 'react'

// The chart library needs a real browser; every call becomes a harmless no-op here.
vi.mock('plotly.js-dist-min', () => {
  const fn = () => Promise.resolve()
  return { default: new Proxy({}, { get: () => fn }) }
})

import App from '../../src/App'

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

async function pickFile(file: File) {
  const input = container.querySelector('input[type="file"]') as HTMLInputElement
  Object.defineProperty(input, 'files', { value: [file], configurable: true })
  await act(async () => {
    input.dispatchEvent(new Event('change', { bubbles: true }))
  })
  await wait()
}

const buttonByText = (text: string) =>
  Array.from(container.querySelectorAll('button')).find((b) => b.textContent?.includes(text)) as
    | HTMLButtonElement
    | undefined

// 20 s at 10 Hz with an 8 N burn from 5 s to 7 s.
const samples = Array.from({ length: 201 }, (_, i) => {
  const t = i / 10
  return { t, f: t >= 5 && t <= 7 ? 8 : 0 }
})

// Imports a file, checks the wizard's messages, plots it, and checks it was added.
async function importPlotAndExpect(file: File, messagesBeforePlot: string[] = []) {
  await pickFile(file)
  for (const m of messagesBeforePlot) expect(container.textContent, m).toContain(m)
  expect(container.querySelector('.diagnostic-error')).toBeNull()
  const plot = buttonByText('Plot This Test')
  expect(plot, 'the mapping wizard should be showing').toBeDefined()
  await act(async () => {
    plot!.click()
  })
  await wait()
  expect(container.querySelector('.file-item')?.textContent).toContain(file.name)
  expect(container.querySelector('.error-boundary')).toBeNull()
}

const text = (name: string, content: string) => new File([content], name)
const bytes = (name: string, b: Buffer) => new File([new Uint8Array(b)], name)

describe('importing real-world file layouts through the app', () => {
  it('semicolons and decimal commas', async () => {
    const body = samples.map((s) => `${s.t.toFixed(1).replace('.', ',')};${s.f.toFixed(1).replace('.', ',')}`)
    await importPlotAndExpect(text('de.csv', ['Zeit (s);Schub (N)', ...body].join('\n')), ['Decimal commas converted'])
  })

  it('tab-delimited text with notes above the header and a units row', async () => {
    const body = samples.map((s) => `${s.t}\t${s.f}`)
    const content = ['Motor test', 'Date: 2016-04-12', '', 'Time\tForce', 's\tN', ...body].join('\n')
    await importPlotAndExpect(text('hmc.txt', content), ['Non-data lines skipped'])
  })

  it('quoted values with a byte-order mark', async () => {
    const body = samples.map((s) => `"${s.t}","${s.f}"`)
    const content = '\uFEFF' + ['"time","thrust"', ...body].join('\r\n')
    await importPlotAndExpect(bytes('bom.csv', Buffer.from(content, 'utf8')))
  })

  it('a wide layout with one variable per row', async () => {
    const content = ['Time,' + samples.map((s) => s.t).join(','), 'Thrust,' + samples.map((s) => s.f).join(',')].join('\n')
    await importPlotAndExpect(text('wide.csv', content), ['Rows turned into columns'])
  })

  it('UTF-16 text', async () => {
    const content = '\uFEFF' + ['time,thrust', ...samples.map((s) => `${s.t},${s.f}`)].join('\n')
    await importPlotAndExpect(bytes('u16.csv', Buffer.from(content, 'utf16le')))
  })

  it('whitespace-separated numbers with no header, in a .dat file', async () => {
    const content = samples.map((s) => `${s.t}   ${s.f}`).join('\n')
    await importPlotAndExpect(text('plain.dat', content), ['No column names found'])
  })

  it('shows a clear message for a file that is not a table', async () => {
    await pickFile(text('notes.txt', 'Just some words.\nNo numbers at all.\n'))
    expect(container.textContent).toContain('No table of numbers found')
    expect(buttonByText('Plot This Test')).toBeUndefined()
  })
})
