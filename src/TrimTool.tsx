import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Plotly from 'plotly.js-dist-min'
import type { Test, TrimRange } from './types'
import { rangeForBurn } from './utils'
import { detectBurns, medianStep } from './analysis/detectBurns'
import DiagnosticsPanel from './components/DiagnosticsPanel'
import { makeDiagnostic } from './shared/errors'
import type { Diagnostic } from './shared/errors'
import { maxOf } from './shared/safeMath'
import { downsampleView, MAX_PLOT_POINTS } from './analysis/downsample'
import './trimTool.css'

interface TrimToolProps {
  test: Test
  initialRange?: TrimRange | null
  /** True while a just-imported test waits for its range to be confirmed. */
  isNew?: boolean
  onConfirm: (trimRange: TrimRange) => void
  onCancel: () => void
}

type Handle = 'start' | 'end'

interface PlotlyInternalAxis {
  l2p: (dataValue: number) => number
  p2l: (pixelValue: number) => number
}
interface PlotlyGraphDiv extends HTMLDivElement {
  _fullLayout?: {
    xaxis: PlotlyInternalAxis
    margin: { l: number; t: number; r: number; b: number }
  }
}

/** A tidy step (1, 2 or 5 × a power of ten) close to `raw`, never smaller than `min`. */
export function niceStep(raw: number, min = 0): number {
  const target = Math.max(raw, min, 1e-6)
  const base = Math.pow(10, Math.floor(Math.log10(target)))
  const frac = target / base
  const mult = frac <= 1 ? 1 : frac <= 2 ? 2 : frac <= 5 ? 5 : 10
  return mult * base
}

const tidy = (v: number) => Number(v.toFixed(6))

export default function TrimTool({ test, initialRange, isNew = false, onConfirm, onCancel }: TrimToolProps) {
  const wrapperRef = useRef<HTMLDivElement>(null)
  const plotRef = useRef<HTMLDivElement>(null)
  const gdRef = useRef<PlotlyGraphDiv | null>(null)
  const dragRef = useRef<Handle | null>(null)
  const startHandleRef = useRef<HTMLDivElement>(null)
  const endHandleRef = useRef<HTMLDivElement>(null)

  const dataMin = test.time[0]
  const dataMax = test.time[test.time.length - 1]

  const detection = useMemo(() => detectBurns(test.time, test.thrust), [test])
  const burns = detection.burns
  const step = useMemo(
    () => niceStep((dataMax - dataMin) / 200, medianStep(test.time)),
    [test, dataMin, dataMax],
  )
  const needsCheck = burns.length > 1 || detection.notes.includes('PRE_IGNITION_SPIKE')

  const defaultRange = (): TrimRange => {
    if (initialRange) return initialRange
    const burn = burns[detection.selected]
    return burn ? rangeForBurn(test.time, burn) : { start: dataMin, end: dataMax }
  }
  const [start, setStart] = useState(() => defaultRange().start)
  const [end, setEnd] = useState(() => defaultRange().end)
  const [chosenBurn, setChosenBurn] = useState<number | null>(null)
  const [diagnostics, setDiagnostics] = useState<Diagnostic[]>([])

  const positionHandle = useCallback((el: HTMLDivElement | null, value: number) => {
    const gd = gdRef.current
    if (!gd?._fullLayout || !el) return
    const px = gd._fullLayout.margin.l + gd._fullLayout.xaxis.l2p(value)
    el.style.left = `${px}px`
  }, [])

  useEffect(() => {
    if (!plotRef.current) return

    // Long recordings are thinned for drawing; the burn detection and metrics use every sample.
    const shown = downsampleView(test.time, test.thrust, MAX_PLOT_POINTS)
    const trace: Partial<Plotly.PlotData> = {
      x: shown.x,
      y: shown.y,
      type: 'scatter',
      mode: 'lines',
      line: { color: '#6ea8ff', width: 2 },
      name: test.name,
    }

    const maxThrust = maxOf(test.thrust)

    const layout: Partial<Plotly.Layout> = {
      paper_bgcolor: '#1c1f26',
      plot_bgcolor: '#1c1f26',
      font: { color: '#e8e9ee' },
      margin: { t: 20, r: 20, b: 50, l: 60 },
      xaxis: { title: { text: 'Time (s)' }, gridcolor: '#33384a', zeroline: false },
      yaxis: {
        title: { text: 'Thrust (N)' },
        gridcolor: '#33384a',
        zeroline: false,
        range: [0, maxThrust * 1.1],
      },
      shapes: [
        {
          type: 'rect', xref: 'x', yref: 'paper',
          x0: dataMin, x1: start, y0: 0, y1: 1,
          fillcolor: 'rgba(0,0,0,0.5)', line: { width: 0 },
        },
        {
          type: 'rect', xref: 'x', yref: 'paper',
          x0: end, x1: dataMax, y0: 0, y1: 1,
          fillcolor: 'rgba(0,0,0,0.5)', line: { width: 0 },
        },
      ],
      showlegend: false,
      autosize: true,
    }

    Plotly.react(plotRef.current, [trace], layout, { responsive: true, displaylogo: false }).then(() => {
      gdRef.current = plotRef.current as PlotlyGraphDiv
      positionHandle(startHandleRef.current, start)
      positionHandle(endHandleRef.current, end)
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [test])

  useEffect(() => {
    const gd = gdRef.current
    if (!gd) return
    // Plotly accepts paths like 'shapes[0].x1', but its typings only describe whole
    // layout objects, so the update is cast.
    Plotly.relayout(gd, {
      'shapes[0].x1': start,
      'shapes[1].x0': end,
    } as unknown as Partial<Plotly.Layout>)
    positionHandle(startHandleRef.current, start)
    positionHandle(endHandleRef.current, end)
  }, [start, end, positionHandle])

  function dataValueFromClientX(clientX: number): number | null {
    const gd = gdRef.current ?? (plotRef.current as PlotlyGraphDiv | null)
    if (!gd?._fullLayout || !wrapperRef.current) return null
    const rect = wrapperRef.current.getBoundingClientRect()
    const pxRelativeToPlotArea = clientX - rect.left - gd._fullLayout.margin.l
    return gd._fullLayout.xaxis.p2l(pxRelativeToPlotArea)
  }

  const clampTo = (v: number) => Math.min(Math.max(v, dataMin), dataMax)

  // ---- Dragging (mouse, touch and pen all arrive as pointer events) ----
  function beginDrag(which: Handle, e: React.PointerEvent<HTMLDivElement>) {
    e.preventDefault()
    dragRef.current = which
    e.currentTarget.setPointerCapture?.(e.pointerId)
    e.currentTarget.focus()
  }

  function moveDrag(e: React.PointerEvent<HTMLDivElement>) {
    const which = dragRef.current
    if (!which) return
    const value = dataValueFromClientX(e.clientX)
    if (value === null) return
    const v = clampTo(value)
    if (which === 'start') positionHandle(startHandleRef.current, Math.min(v, end))
    else positionHandle(endHandleRef.current, Math.max(v, start))
  }

  function endDrag(e: React.PointerEvent<HTMLDivElement>) {
    const which = dragRef.current
    if (!which) return
    dragRef.current = null
    e.currentTarget.releasePointerCapture?.(e.pointerId)
    const value = dataValueFromClientX(e.clientX)
    if (value === null) return
    const v = clampTo(value)
    setChosenBurn(null)
    if (which === 'start') setStart(tidy(Math.min(v, end)))
    else setEnd(tidy(Math.max(v, start)))
  }

  // ---- Keyboard: arrows move by one step, Shift by ten, Home/End jump to the data ends ----
  function moveBy(which: Handle, delta: number) {
    setChosenBurn(null)
    if (which === 'start') setStart((prev) => tidy(Math.max(dataMin, Math.min(end, prev + delta))))
    else setEnd((prev) => tidy(Math.max(start, Math.min(dataMax, prev + delta))))
  }

  function handleKey(which: Handle, e: React.KeyboardEvent<HTMLDivElement>) {
    const size = (e.shiftKey ? 10 : 1) * step
    if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') moveBy(which, -size)
    else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') moveBy(which, size)
    else if (e.key === 'Home') moveBy(which, -Infinity)
    else if (e.key === 'End') moveBy(which, Infinity)
    else return
    e.preventDefault()
  }

  function chooseBurn(index: number) {
    const range = rangeForBurn(test.time, burns[index])
    setStart(tidy(range.start))
    setEnd(tidy(range.end))
    setChosenBurn(index)
    setDiagnostics([])
  }

  function handleConfirm() {
    if (start >= end) {
      setDiagnostics([makeDiagnostic('TRIM_START_AFTER_END')])
      return
    }
    onConfirm({ start, end })
  }

  const handleProps = (which: Handle) => ({
    role: 'slider' as const,
    tabIndex: 0,
    'aria-orientation': 'horizontal' as const,
    'aria-label': which === 'start' ? 'Trim start' : 'Trim end',
    'aria-valuemin': which === 'start' ? dataMin : start,
    'aria-valuemax': which === 'start' ? end : dataMax,
    'aria-valuenow': which === 'start' ? start : end,
    onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => beginDrag(which, e),
    onPointerMove: moveDrag,
    onPointerUp: endDrag,
    onPointerCancel: () => {
      dragRef.current = null
    },
    onKeyDown: (e: React.KeyboardEvent<HTMLDivElement>) => handleKey(which, e),
  })

  const shown: Diagnostic[] =
    burns.length > 1 ? [makeDiagnostic('TRIM_MULTIPLE_BURNS', { count: burns.length }), ...diagnostics] : diagnostics

  return (
    <div className="trim-tool">
      <p className="hint">
        {needsCheck
          ? 'A spike before ignition or more than one burn was found, so please check the range. '
          : ''}
        Drag the green lines, or select one and use the arrow keys (Shift for bigger steps), to choose the part of
        the recording to use. Data outside the lines is ignored.
        {isNew ? ' Confirm to add the test.' : ''}
      </p>

      {burns.length > 1 && (
        <div className="trim-burns" role="group" aria-label="Burns found">
          {burns.map((b, i) => (
            <button
              key={i}
              type="button"
              className="secondary"
              aria-pressed={chosenBurn === i}
              onClick={() => chooseBurn(i)}
            >
              Burn {i + 1} · {b.impulse.toFixed(1)} N·s
            </button>
          ))}
        </div>
      )}

      <div ref={wrapperRef} className="trim-chart-wrapper">
        <div ref={plotRef} style={{ width: '100%', height: '100%' }} />
        <div ref={startHandleRef} className="trim-handle" {...handleProps('start')} />
        <div ref={endHandleRef} className="trim-handle" {...handleProps('end')} />
      </div>

      <div className="mapping-row">
        <span>Start (s)</span>
        <div className="stepper">
          <button type="button" className="step-btn" aria-label="Start earlier" onClick={() => moveBy('start', -step)}>−</button>
          <input
            type="number"
            aria-label="Trim start (s)"
            step={step}
            value={start}
            onChange={(e) => {
              const v = parseFloat(e.target.value)
              if (!isNaN(v)) {
                setChosenBurn(null)
                setStart(Math.min(Math.max(v, dataMin), end))
              }
            }}
          />
          <button type="button" className="step-btn" aria-label="Start later" onClick={() => moveBy('start', step)}>+</button>
        </div>
      </div>

      <div className="mapping-row">
        <span>End (s)</span>
        <div className="stepper">
          <button type="button" className="step-btn" aria-label="End earlier" onClick={() => moveBy('end', -step)}>−</button>
          <input
            type="number"
            aria-label="Trim end (s)"
            step={step}
            value={end}
            onChange={(e) => {
              const v = parseFloat(e.target.value)
              if (!isNaN(v)) {
                setChosenBurn(null)
                setEnd(Math.max(Math.min(v, dataMax), start))
              }
            }}
          />
          <button type="button" className="step-btn" aria-label="End later" onClick={() => moveBy('end', step)}>+</button>
        </div>
      </div>

      <DiagnosticsPanel diagnostics={shown} />

      <div className="trim-actions">
        <button onClick={handleConfirm}>Confirm Trim Range</button>
        <button className="secondary" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  )
}
