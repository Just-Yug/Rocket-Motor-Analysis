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

const wait = (ms = 60) =>
  act(async () => {
    await new Promise((r) => setTimeout(r, ms))
  })

async function pickFiles(files: File[]) {
  const input = container.querySelector('input[type="file"]') as HTMLInputElement
  Object.defineProperty(input, 'files', { value: files, configurable: true })
  await act(async () => {
    input.dispatchEvent(new Event('change', { bubbles: true }))
  })
  await wait()
}

// 20 s recording at 10 Hz with an 8 N burn from 5 s to 7 s.
function csvBurn(opts: { spike?: boolean; negative?: boolean } = {}): string {
  const rows = ['time,thrust']
  for (let i = 0; i <= 200; i++) {
    const t = i / 10
    let f = t >= 5 && t <= 7 ? 8 : 0
    if (opts.spike && i === 10) f = 3
    if (opts.negative) f = -1 - (i % 3) * 0.1
    rows.push(`${t},${f}`)
  }
  return rows.join('\n')
}

const buttonByText = (text: string) =>
  Array.from(container.querySelectorAll('button')).find((b) => b.textContent?.includes(text)) as
    | HTMLButtonElement
    | undefined

async function importAndPlot(name: string, content: string) {
  await pickFiles([new File([content], name, { type: 'text/csv' })])
  const plot = buttonByText('Plot This Test')
  expect(plot, 'the mapping wizard should be showing').toBeDefined()
  await act(async () => {
    plot!.click()
  })
  await wait()
}

describe('App import flow', () => {
  it('imports a clean CSV, adds it to the list, and shows no messages', async () => {
    await importAndPlot('good.csv', csvBurn())
    expect(container.querySelector('.file-item')?.textContent).toContain('good.csv')
    expect(container.querySelector('.diagnostic')).toBeNull()
    expect(container.querySelector('.error-boundary')).toBeNull()
  })

  it('warns when the same file name is imported twice, and still adds it', async () => {
    await importAndPlot('dup.csv', csvBurn())
    await importAndPlot('dup.csv', csvBurn())
    expect(container.querySelectorAll('.file-item').length).toBe(2)
    expect(container.textContent).toContain('Duplicate file name')
  })

  it('warns "No burn detected" but still adds a test whose thrust never rises', async () => {
    await importAndPlot('neg.csv', csvBurn({ negative: true }))
    expect(container.querySelector('.file-item')?.textContent).toContain('neg.csv')
    expect(container.textContent).toContain('No burn detected')
  })

  it('opens the trim tool for a pre-ignition spike instead of adding the test', async () => {
    await importAndPlot('spike.csv', csvBurn({ spike: true }))
    expect(container.querySelector('.file-item')).toBeNull()
    expect(container.textContent?.toLowerCase()).toContain('trim')
    expect(container.querySelector('.error-boundary')).toBeNull()
  })

  it('rejects an unsupported file type with a clear message', async () => {
    await pickFiles([new File(['x'], 'photo.png')])
    expect(container.textContent).toContain('File type not supported')
    expect(container.textContent).toContain('“photo.png”')
  })

  it('rejects an empty file', async () => {
    await pickFiles([new File([], 'empty.csv')])
    expect(container.textContent).toContain('File is empty')
  })

  it('says only the first file was imported when several are chosen', async () => {
    await pickFiles([new File([csvBurn()], 'a.csv'), new File([csvBurn()], 'b.csv')])
    expect(container.textContent).toContain('Only one file imported')
    expect(container.textContent).toContain('2 files')
    expect(buttonByText('Plot This Test')).toBeDefined()
  })

  it('lets the user dismiss a message', async () => {
    await pickFiles([new File([], 'empty.csv')])
    expect(container.querySelector('.diagnostic')).not.toBeNull()
    await act(async () => {
      ;(container.querySelector('.diagnostic-dismiss') as HTMLButtonElement).click()
    })
    expect(container.querySelector('.diagnostic')).toBeNull()
  })
})
