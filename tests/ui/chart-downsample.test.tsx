// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { act } from 'react'

type Handler = (data: Record<string, unknown>) => void
const plotly = vi.hoisted(() => ({
  react: vi.fn(),
  restyle: vi.fn(() => Promise.resolve()),
  relayout: vi.fn(() => Promise.resolve()),
  handlers: {} as Record<string, Handler>,
}))
vi.mock('plotly.js-dist-min', () => ({ default: plotly }))

import ThrustChart from '../../src/ThrustChart'
import TrimTool from '../../src/TrimTool'
import type { Test } from '../../src/types'

;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let container: HTMLDivElement
let root: Root
beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  plotly.handlers = {}
  plotly.react.mockReset()
  plotly.restyle.mockClear()
  // Like Plotly, give the drawn element event methods.
  plotly.react.mockImplementation((el: HTMLElement & { on?: unknown; removeAllListeners?: unknown }) => {
    el.on = (event: string, handler: Handler) => {
      plotly.handlers[event] = handler
    }
    el.removeAllListeners = (event: string) => {
      delete plotly.handlers[event]
    }
    return Promise.resolve()
  })
})
afterEach(() => {
  vi.useRealTimers()
  act(() => root.unmount())
  container.remove()
})

/** 600 s at 100 Hz (60,001 samples) with a 6 N burn and one tall one-sample spike. */
function longTest(): Test {
  const time = Array.from({ length: 60_001 }, (_, i) => i / 100)
  const thrust = time.map((t, i) => (t >= 100 && t < 400 ? 6 + 0.1 * Math.sin(i) : 0))
  thrust[31_234] = 9
  return { id: 'long', name: 'long.csv', time, thrust, trimRange: null }
}

const firstTrace = () => (plotly.react.mock.calls[0] as unknown[])[1] as Array<{ x: number[]; y: number[] }>

describe('ThrustChart with a long recording', () => {
  it('draws a thinned line that keeps the ends and the peak', async () => {
    const test = longTest()
    await act(async () => root.render(<ThrustChart test={{ ...test, trimRange: { start: 0, end: 600 } }} />))
    const trace = firstTrace()[0]
    expect(trace.x.length).toBeLessThanOrEqual(5000)
    expect(trace.x.length).toBe(trace.y.length)
    expect(trace.x[0]).toBe(0)
    expect(trace.x[trace.x.length - 1]).toBe(600)
    expect(trace.y).toContain(9)
  })

  it('draws every sample of a short recording', async () => {
    const time = Array.from({ length: 800 }, (_, i) => i / 100)
    const thrust = time.map((t) => (t >= 2 && t < 4 ? 5 : 0))
    await act(async () => root.render(<ThrustChart test={{ id: 's', name: 's.csv', time, thrust, trimRange: null }} />))
    expect(firstTrace()[0].x.length).toBe(800)
  })

  it('redraws the visible part in full detail when zoomed, and the overview when zoomed out', async () => {
    await act(async () => root.render(<ThrustChart test={longTest()} />))
    vi.useFakeTimers()
    const onRelayout = plotly.handlers['plotly_relayout']
    expect(onRelayout).toBeDefined()

    act(() => onRelayout({ 'xaxis.range[0]': 150, 'xaxis.range[1]': 152 }))
    vi.advanceTimersByTime(150)
    expect(plotly.restyle).toHaveBeenCalledTimes(1)
    const zoomed = (plotly.restyle.mock.calls[0] as unknown[])[1] as { x: number[][]; y: number[][] }
    expect(zoomed.x[0].length).toBeGreaterThan(190) // 2 s at 100 Hz: every sample
    expect(zoomed.x[0].length).toBeLessThan(215)
    expect(zoomed.x[0][0]).toBeLessThanOrEqual(150)
    expect(zoomed.x[0][zoomed.x[0].length - 1]).toBeGreaterThanOrEqual(152)

    act(() => onRelayout({ 'xaxis.autorange': true }))
    vi.advanceTimersByTime(150)
    const back = (plotly.restyle.mock.calls[1] as unknown[])[1] as { x: number[][] }
    expect(back.x[0].length).toBeLessThanOrEqual(5000)
    expect(back.x[0].length).toBeGreaterThan(1000)
  })

  it('ignores relayout events that are not about the time axis', async () => {
    await act(async () => root.render(<ThrustChart test={longTest()} />))
    vi.useFakeTimers()
    act(() => plotly.handlers['plotly_relayout']({ 'yaxis.range[0]': 0, 'yaxis.range[1]': 5 }))
    vi.advanceTimersByTime(300)
    expect(plotly.restyle).not.toHaveBeenCalled()
  })
})

describe('TrimTool with a long recording', () => {
  it('draws a thinned line but still finds the burn from every sample', async () => {
    const test = longTest()
    await act(async () => root.render(<TrimTool test={test} onConfirm={() => {}} onCancel={() => {}} />))
    const trace = firstTrace()[0]
    expect(trace.x.length).toBeLessThanOrEqual(5000)
    expect(trace.y).toContain(9)
    // The default range comes from the burn found in the full data (100 s to 399.99 s).
    const start = container.querySelector('[aria-label="Trim start (s)"]') as HTMLInputElement
    expect(parseFloat(start.value)).toBeCloseTo(100 - 2, 1)
  })
})
