// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { act } from 'react'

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

async function pickFile(name: string, content: string) {
  const input = container.querySelector('input[type="file"]') as HTMLInputElement
  Object.defineProperty(input, 'files', { value: [new File([content], name, { type: 'text/csv' })], configurable: true })
  await act(async () => {
    input.dispatchEvent(new Event('change', { bubbles: true }))
  })
  await wait()
}

const field = (label: string) => container.querySelector(`[aria-label="${label}"]`) as HTMLSelectElement | HTMLInputElement | null
const plotButton = () =>
  Array.from(container.querySelectorAll('button')).find((b) => b.textContent?.includes('Plot This Test')) as HTMLButtonElement

async function setSelect(label: string, value: string) {
  const el = field(label) as HTMLSelectElement
  expect(el, `control “${label}” should exist`).not.toBeNull()
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!.call(el, value)
    el.dispatchEvent(new Event('change', { bubbles: true }))
  })
}
async function setInput(label: string, value: string) {
  const el = field(label) as HTMLInputElement
  expect(el, `control “${label}” should exist`).not.toBeNull()
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, value)
    el.dispatchEvent(new Event('input', { bubbles: true }))
  })
}
async function plot() {
  await act(async () => {
    plotButton().click()
  })
  await wait()
}

describe('mapping wizard', () => {
  it('reads a timestamp column (thruster-style file) and plots it', async () => {
    const rows = ['time,ton,thrust,mfr,vl,anomaly_code']
    for (let i = 0; i < 3000; i++) {
      const total = Math.floor(i / 100)
      const ts = `2021-08-22 08:00:${String(total).padStart(2, '0')}.${String(i % 100).padStart(2, '0')}0`
      const on = i >= 117 && i <= 2900
      rows.push(`${ts},${on ? 1 : 0},${on ? 6 : 0},0,0,0`)
    }
    await pickFile('thruster.csv', rows.join('\n'))
    expect((field('Time source') as HTMLSelectElement).value).toBe('0')
    expect((field('Thrust source') as HTMLSelectElement).value).toBe('2')
    expect(plotButton().disabled).toBe(false)
    await plot()
    expect(container.querySelector('.file-item')?.textContent).toContain('thruster.csv')
    expect(container.textContent).toContain('H6')
  })

  it('reads ms and lbf from column names', async () => {
    const rows = ['timestamp_ms,thrust_lbf']
    for (let i = 0; i <= 1000; i++) rows.push(`${i * 5},${i >= 200 && i < 600 ? 2 : 0}`)
    await pickFile('imperial.csv', rows.join('\n'))
    expect((field('Time format') as HTMLSelectElement).value).toBe('ms')
    expect((field('Thrust unit') as HTMLSelectElement).value).toBe('lbf')
    await plot()
    expect(container.textContent).toContain('D9')
  })

  it('recovers from constant time by switching to a sample rate', async () => {
    const rows = ['time,thrust']
    for (let i = 0; i <= 500; i++) rows.push(`1,${i >= 100 && i < 300 ? 8 : 0}`)
    await pickFile('constant.csv', rows.join('\n'))
    expect(container.textContent).toContain('Time never changes')
    expect(plotButton().disabled).toBe(true)
    await setSelect('Time source', 'none')
    expect(container.textContent).toContain('Enter a sample rate')
    expect(plotButton().disabled).toBe(true)
    await setInput('Sample rate (Hz)', '100')
    expect(container.textContent).not.toContain('Enter a sample rate')
    expect(plotButton().disabled).toBe(false)
    await plot()
    expect(container.querySelector('.file-item')?.textContent).toContain('constant.csv')
  })

  it('shows calibration inputs for raw units and applies them', async () => {
    const rows = ['time,thrust']
    for (let i = 0; i <= 500; i++) rows.push(`${i / 100},${i >= 100 && i < 300 ? 8500 : 500}`)
    await pickFile('counts.csv', rows.join('\n'))
    expect(field('Calibration factor')).toBeNull()
    await setSelect('Thrust unit', 'raw')
    expect(field('Calibration factor')).not.toBeNull()
    await setInput('Calibration factor', '0.001')
    await setInput('Calibration offset', '-0.5')
    expect(container.querySelector('.mapping-report')?.textContent).toContain('0 to 8 N')
  })
})
