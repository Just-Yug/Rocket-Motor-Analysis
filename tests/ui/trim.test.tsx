// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { act } from 'react'
import type { ReactElement } from 'react'

vi.mock('plotly.js-dist-min', () => {
  const fn = () => Promise.resolve()
  return { default: new Proxy({}, { get: () => fn }) }
})

import App from '../../src/App'
import TrimTool, { niceStep } from '../../src/TrimTool'
import MetricsPanel from '../../src/MetricsPanel'
import type { Test } from '../../src/types'

;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let container: HTMLDivElement
let root: Root
beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})
afterEach(() => {
  act(() => root.unmount())
  container.remove()
})

const wait = (ms = 60) =>
  act(async () => {
    await new Promise((r) => setTimeout(r, ms))
  })

async function mount(element: ReactElement) {
  act(() => root.render(element))
  await wait()
}

/** 10 s at 100 Hz with a 5 N burn from 2 s to 3 s and an 8 N burn from 6 s to 8 s. */
function twoBurns(): Test {
  const time = Array.from({ length: 1001 }, (_, i) => i / 100)
  const thrust = time.map((t) => (t >= 2 && t < 3 ? 5 : t >= 6 && t < 8 ? 8 : 0))
  return { id: 't1', name: 'two-burns.csv', time, thrust, trimRange: null }
}

const byLabel = (label: string) => container.querySelector(`[aria-label="${label}"]`) as HTMLElement
const input = (label: string) => byLabel(label) as HTMLInputElement
const buttonByText = (text: string) =>
  Array.from(container.querySelectorAll('button')).find((b) => b.textContent?.includes(text)) as HTMLButtonElement | undefined

function key(el: HTMLElement, k: string, shiftKey = false) {
  act(() => {
    el.dispatchEvent(new KeyboardEvent('keydown', { key: k, shiftKey, bubbles: true, cancelable: true }))
  })
}

function pointer(el: HTMLElement, type: string, clientX: number) {
  act(() => {
    el.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, clientX }))
  })
}

describe('niceStep', () => {
  it('rounds to 1, 2 or 5 times a power of ten and respects the minimum', () => {
    expect(niceStep(0.03, 0.01)).toBe(0.05)
    expect(niceStep(0.05, 0.01)).toBe(0.05)
    expect(niceStep(0.0049, 0.01)).toBe(0.01)
    expect(niceStep(0.2, 0.001)).toBe(0.2)
    expect(niceStep(1.4, 0)).toBe(2)
    expect(niceStep(7, 0.01)).toBe(10)
    expect(niceStep(0.0001, 0.004)).toBe(0.005)
  })
})

describe('TrimTool', () => {
  it('opens on the largest burn with burn buttons when there are several', async () => {
    await mount(<TrimTool test={twoBurns()} isNew onConfirm={() => {}} onCancel={() => {}} />)
    expect(buttonByText('Burn 1')).toBeDefined()
    expect(buttonByText('Burn 2')).toBeDefined()
    expect(container.textContent).toContain('More than one burn found')
    // Burn 2 (8 N for 2 s) is larger: range = its ignition and burnout padded by half its length.
    expect(parseFloat(input('Trim start (s)').value)).toBeCloseTo(6 - 0.995, 3)
    expect(parseFloat(input('Trim end (s)').value)).toBeCloseTo(7.99 + 0.995, 3)
  })

  it('moves to another burn when its button is pressed', async () => {
    await mount(<TrimTool test={twoBurns()} onConfirm={() => {}} onCancel={() => {}} />)
    act(() => buttonByText('Burn 1')!.click())
    expect(parseFloat(input('Trim start (s)').value)).toBeCloseTo(2 - 0.495, 3)
    expect(parseFloat(input('Trim end (s)').value)).toBeCloseTo(2.99 + 0.495, 3)
    expect(buttonByText('Burn 1')!.getAttribute('aria-pressed')).toBe('true')
  })

  it('moves the handles with the arrow keys, Shift and Home/End, and never lets them cross', async () => {
    await mount(<TrimTool test={twoBurns()} initialRange={{ start: 1, end: 9 }} onConfirm={() => {}} onCancel={() => {}} />)
    const start = byLabel('Trim start')
    const end = byLabel('Trim end')
    expect(start.getAttribute('role')).toBe('slider')
    key(start, 'ArrowRight')
    expect(parseFloat(input('Trim start (s)').value)).toBeCloseTo(1.05, 6) // step 0.05 s
    key(start, 'ArrowRight', true)
    expect(parseFloat(input('Trim start (s)').value)).toBeCloseTo(1.55, 6) // Shift = ten steps
    key(start, 'ArrowLeft')
    expect(parseFloat(input('Trim start (s)').value)).toBeCloseTo(1.5, 6)
    key(start, 'Home')
    expect(parseFloat(input('Trim start (s)').value)).toBe(0)
    key(start, 'End') // cannot pass the end handle
    expect(parseFloat(input('Trim start (s)').value)).toBe(9)
    key(end, 'ArrowLeft', true) // cannot go before the start handle
    expect(parseFloat(input('Trim end (s)').value)).toBe(9)
    key(end, 'End')
    expect(parseFloat(input('Trim end (s)').value)).toBe(10)
    expect(start.getAttribute('aria-valuenow')).toBe('9')
  })

  it('drags a handle with pointer events (mouse, touch or pen)', async () => {
    await mount(<TrimTool test={twoBurns()} initialRange={{ start: 1, end: 9 }} onConfirm={() => {}} onCancel={() => {}} />)
    // Stand-in for Plotly's axis: 100 pixels per second, no margin.
    const plot = container.querySelector('.trim-chart-wrapper > div') as HTMLElement & { _fullLayout?: unknown }
    plot._fullLayout = { xaxis: { l2p: (v: number) => v * 100, p2l: (p: number) => p / 100 }, margin: { l: 0, t: 0, r: 0, b: 0 } }
    const end = byLabel('Trim end')
    pointer(end, 'pointerdown', 900)
    pointer(end, 'pointermove', 700)
    pointer(end, 'pointerup', 700)
    expect(parseFloat(input('Trim end (s)').value)).toBe(7)
    const start = byLabel('Trim start')
    pointer(start, 'pointerdown', 100)
    pointer(start, 'pointermove', 400)
    pointer(start, 'pointerup', 400)
    expect(parseFloat(input('Trim start (s)').value)).toBe(4)
    // Dragging past the other handle stops at it.
    pointer(start, 'pointerdown', 400)
    pointer(start, 'pointerup', 950)
    expect(parseFloat(input('Trim start (s)').value)).toBe(7)
  })

  it('confirms the chosen range and cancels without confirming', async () => {
    const onConfirm = vi.fn()
    const onCancel = vi.fn()
    await mount(<TrimTool test={twoBurns()} initialRange={{ start: 1, end: 4 }} onConfirm={onConfirm} onCancel={onCancel} />)
    act(() => buttonByText('Confirm Trim Range')!.click())
    expect(onConfirm).toHaveBeenCalledWith({ start: 1, end: 4 })
    act(() => buttonByText('Cancel')!.click())
    expect(onCancel).toHaveBeenCalledTimes(1)
  })

  it('uses the fine step buttons and keeps plain recordings simple', async () => {
    const test = twoBurns()
    test.thrust = test.time.map((t) => (t >= 2 && t < 3 ? 5 : 0))
    await mount(<TrimTool test={test} initialRange={{ start: 1, end: 4 }} onConfirm={() => {}} onCancel={() => {}} />)
    expect(buttonByText('Burn 1')).toBeUndefined()
    act(() => (byLabel('Start later') as HTMLButtonElement).click())
    expect(parseFloat(input('Trim start (s)').value)).toBeCloseTo(1.05, 6)
    act(() => (byLabel('End earlier') as HTMLButtonElement).click())
    expect(parseFloat(input('Trim end (s)').value)).toBeCloseTo(3.95, 6)
  })
})

describe('MetricsPanel reasons', () => {
  const base = (thrust: number[], time?: number[]): Test => ({
    id: 'm',
    name: 'run.csv',
    time: time ?? thrust.map((_, i) => i / 100),
    thrust,
    trimRange: null,
  })

  it('explains that only short spikes were found', async () => {
    const thrust = Array.from({ length: 500 }, (_, i) => (i === 100 || i === 300 ? 5 : 0))
    await mount(<MetricsPanel test={base(thrust)} />)
    expect(container.textContent).toContain('Only short spikes found')
    expect(container.querySelector('.metrics')).toBeNull()
  })

  it('explains flat thrust and an empty selection', async () => {
    await mount(<MetricsPanel test={base(Array(300).fill(3))} />)
    expect(container.textContent).toContain('Thrust is flat')
    await mount(<MetricsPanel test={base([], [])} />)
    expect(container.textContent).toContain('No thrust data')
  })

  it('warns when the recording ends during the burn but still shows metrics', async () => {
    const thrust = Array.from({ length: 1000 }, (_, i) => (i >= 800 ? 8 : 0))
    await mount(<MetricsPanel test={base(thrust)} />)
    expect(container.textContent).toContain('Recording ends during the burn')
    expect(container.querySelector('.metrics')).not.toBeNull()
  })

  it('names the analysed burn and offers to choose another', async () => {
    const onChoose = vi.fn()
    await mount(<MetricsPanel test={twoBurns()} onChooseBurn={onChoose} />)
    expect(container.textContent).toContain('Burn 2 of 2')
    expect(container.textContent).toContain('More than one burn found')
    act(() => buttonByText('Choose burn')!.click())
    expect(onChoose).toHaveBeenCalledTimes(1)
  })

  it('shows no extra messages for a clean single burn', async () => {
    const thrust = Array.from({ length: 1000 }, (_, i) => (i >= 200 && i < 400 ? 8 : 0))
    await mount(<MetricsPanel test={base(thrust)} />)
    expect(container.querySelector('.diagnostic')).toBeNull()
    expect(container.textContent).not.toContain('Burn 1 of')
  })
})

describe('Trim tool inside the app', () => {
  function csvTwoBurns(): string {
    const rows = ['time,thrust']
    for (let i = 0; i <= 1000; i++) {
      const t = i / 100
      rows.push(`${t},${t >= 2 && t < 3 ? 5 : t >= 6 && t < 8 ? 8 : 0}`)
    }
    return rows.join('\n')
  }

  async function importTwoBurns() {
    act(() => root.render(<App />))
    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement
    Object.defineProperty(fileInput, 'files', { value: [new File([csvTwoBurns()], 'pulse.csv', { type: 'text/csv' })], configurable: true })
    await act(async () => {
      fileInput.dispatchEvent(new Event('change', { bubbles: true }))
    })
    await wait(100)
    act(() => buttonByText('Plot This Test')!.click())
    await wait(100)
  }

  it('opens the trim tool for a recording with two burns, lets the user pick one and adds the test', async () => {
    await importTwoBurns()
    expect(container.querySelector('.file-item')).toBeNull()
    expect(buttonByText('Burn 2')).toBeDefined()
    act(() => buttonByText('Burn 1')!.click())
    act(() => buttonByText('Confirm Trim Range')!.click())
    await wait()
    expect(container.querySelector('.file-item')?.textContent).toContain('pulse.csv')
    // Only the first burn (5 N) is inside the trim range now.
    expect(container.textContent).toContain('5.00 N')
    expect(container.textContent).not.toContain('Burn 1 of')
  })

  it('discards the test when the trim tool is cancelled', async () => {
    await importTwoBurns()
    act(() => buttonByText('Cancel')!.click())
    await wait()
    expect(container.querySelector('.file-item')).toBeNull()
    expect(container.textContent).toContain('Drop CSV/Excel file here')
  })

  it('names the burn and reopens the trim tool from the metrics panel', async () => {
    await importTwoBurns()
    // Use the whole recording, so both burns count.
    key(byLabel('Trim start'), 'Home')
    key(byLabel('Trim end'), 'End')
    act(() => buttonByText('Confirm Trim Range')!.click())
    await wait()
    expect(container.textContent).toContain('Burn 2 of 2')
    act(() => buttonByText('Choose burn')!.click())
    await wait()
    expect(buttonByText('Confirm Trim Range')).toBeDefined()
    // Reopened tests keep their range; cancelling keeps the test.
    act(() => buttonByText('Cancel')!.click())
    await wait()
    expect(container.querySelector('.file-item')).not.toBeNull()
  })
})
