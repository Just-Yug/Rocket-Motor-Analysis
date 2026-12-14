// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { act } from 'react'
import * as XLSX from 'xlsx'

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

type Cell = string | number | null

function workbook(sheets: Array<{ name: string; aoa: Cell[][]; tweak?: (ws: XLSX.WorkSheet) => void }>): Uint8Array {
  const wb = XLSX.utils.book_new()
  for (const s of sheets) {
    const ws = XLSX.utils.aoa_to_sheet(s.aoa)
    s.tweak?.(ws)
    XLSX.utils.book_append_sheet(wb, ws, s.name)
  }
  const out = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer | Uint8Array
  return out instanceof Uint8Array ? out : new Uint8Array(out)
}

function burn(n = 501): Cell[][] {
  const rows: Cell[][] = [['Time (s)', 'Thrust (N)']]
  for (let i = 0; i < n; i++) rows.push([i / 100, i >= 100 && i < 300 ? 8 : 0])
  return rows
}

const wait = (ms = 80) =>
  act(async () => {
    await new Promise((r) => setTimeout(r, ms))
  })

async function pickFile(name: string, bytes: Uint8Array) {
  const input = container.querySelector('input[type="file"]') as HTMLInputElement
  const file = new File([bytes], name, { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
  Object.defineProperty(input, 'files', { value: [file], configurable: true })
  await act(async () => {
    input.dispatchEvent(new Event('change', { bubbles: true }))
  })
  await wait()
}

const field = (label: string) => container.querySelector(`[aria-label="${label}"]`) as HTMLSelectElement | null
const plotButton = () =>
  Array.from(container.querySelectorAll('button')).find((b) => b.textContent?.includes('Plot This Test')) as HTMLButtonElement

async function setSelect(label: string, value: string) {
  const el = field(label) as HTMLSelectElement
  expect(el, `control “${label}” should exist`).not.toBeNull()
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!.call(el, value)
    el.dispatchEvent(new Event('change', { bubbles: true }))
  })
  await wait()
}

async function plot() {
  await act(async () => {
    plotButton().click()
  })
  await wait()
}

describe('Excel import in the app', () => {
  it('imports a one-sheet workbook with no sheet menu and no messages after plotting', async () => {
    await pickFile('run1.xlsx', workbook([{ name: 'Data', aoa: burn() }]))
    expect(field('Worksheet')).toBeNull()
    expect((field('Time source') as HTMLSelectElement).value).toBe('0')
    expect((field('Thrust source') as HTMLSelectElement).value).toBe('1')
    await plot()
    expect(container.querySelector('.file-item')?.textContent).toContain('run1.xlsx')
    expect(container.textContent).toContain('D8')
    expect(container.querySelector('.diagnostics')).toBeNull()
  })

  it('offers a Worksheet menu for several sheets and switches between them', async () => {
    const summary: Cell[][] = [['Item', 'Value'], ['Peak', 8], ['Impulse', 16], ['Burn', 2]]
    await pickFile('multi.xlsx', workbook([{ name: 'Summary', aoa: summary }, { name: 'Data', aoa: burn() }]))
    const picker = field('Worksheet') as HTMLSelectElement
    expect(picker).not.toBeNull()
    expect(picker.value).toBe('1') // the sheet with the most numbers is opened first
    expect(container.textContent).toContain('Sheet chosen automatically')
    expect(container.textContent).toContain('Time (s)')

    await setSelect('Worksheet', '0')
    expect((field('Worksheet') as HTMLSelectElement).value).toBe('0')
    expect(container.textContent).toContain('Item')
    expect(container.textContent).not.toContain('Time (s)')

    await setSelect('Worksheet', '1')
    expect(container.textContent).toContain('Time (s)')
    await plot()
    expect(container.querySelector('.file-item')?.textContent).toContain('multi.xlsx')
  })

  it('stays on the current sheet and explains when the chosen sheet has no table', async () => {
    await pickFile(
      'notes.xlsx',
      workbook([{ name: 'Words', aoa: [['hello', 'world'], ['a', 'b']] }, { name: 'Data', aoa: burn() }]),
    )
    expect((field('Worksheet') as HTMLSelectElement).value).toBe('1')
    await setSelect('Worksheet', '0')
    expect(container.textContent).toContain('No table of numbers on this sheet')
    expect((field('Worksheet') as HTMLSelectElement).value).toBe('1')
    expect(plotButton().disabled).toBe(false)
  })

  it('reads an Excel time column and plots it', async () => {
    const aoa: Cell[][] = [['Time', 'Thrust (N)']]
    for (let i = 0; i < 501; i++) aoa.push([(8.5 * 3600 + i / 100) / 86400, i >= 100 && i < 300 ? 8 : 0])
    const tweak = (ws: XLSX.WorkSheet) => {
      for (let r = 2; r <= 502; r++) ws[`A${r}`].z = 'hh:mm:ss.000'
    }
    await pickFile('clock.xlsx', workbook([{ name: 'Data', aoa, tweak }]))
    expect((field('Time format') as HTMLSelectElement).value).toBe('excelDays')
    await plot()
    expect(container.textContent).toContain('D8')
  })

  it('shows a clear message for a damaged workbook', async () => {
    const good = workbook([{ name: 'Data', aoa: burn(50) }])
    await pickFile('broken.xlsx', good.slice(0, 120))
    expect(container.querySelector('.mapping-box')).toBeNull()
    expect(container.querySelector('.diagnostics')).not.toBeNull()
  })
})
