import { useCallback, useEffect, useRef, useState } from 'react'
import Plotly from 'plotly.js-dist-min'
import type { Test, TrimRange } from './types'
import { countUpwardCrossings } from './utils'
import DiagnosticsPanel from './components/DiagnosticsPanel'
import { makeDiagnostic } from './shared/errors'
import type { Diagnostic } from './shared/errors'
import { maxOf } from './shared/safeMath'

interface TrimToolProps {
  test: Test
  initialRange?: TrimRange | null
  onConfirm: (trimRange: TrimRange) => void
}

type DragTarget = 'start' | 'end' | null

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

export default function TrimTool({ test, initialRange, onConfirm }: TrimToolProps) {
  const wrapperRef = useRef<HTMLDivElement>(null)
  const plotRef = useRef<HTMLDivElement>(null)
  const gdRef = useRef<PlotlyGraphDiv | null>(null)
  const dragTargetRef = useRef<DragTarget>(null)
  const startHandleRef = useRef<HTMLDivElement>(null)
  const endHandleRef = useRef<HTMLDivElement>(null)

  const dataMin = test.time[0]
  const dataMax = test.time[test.time.length - 1]

  const [start, setStart] = useState(initialRange?.start ?? dataMin)
  const [end, setEnd] = useState(initialRange?.end ?? dataMax)
  const [diagnostics, setDiagnostics] = useState<Diagnostic[]>([])

  const crossingCount = countUpwardCrossings(test.thrust)

  const positionHandle = useCallback((el: HTMLDivElement | null, value: number) => {
    const gd = gdRef.current
    if (!gd?._fullLayout || !el) return
    const px = gd._fullLayout.margin.l + gd._fullLayout.xaxis.l2p(value)
    el.style.left = `${px}px`
  }, [])

  useEffect(() => {
    if (!plotRef.current) return

    const trace: Partial<Plotly.PlotData> = {
      x: test.time,
      y: test.thrust,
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
    const gd = gdRef.current
    if (!gd?._fullLayout || !wrapperRef.current) return null
    const rect = wrapperRef.current.getBoundingClientRect()
    const pxRelativeToPlotArea = clientX - rect.left - gd._fullLayout.margin.l
    return gd._fullLayout.xaxis.p2l(pxRelativeToPlotArea)
  }

  useEffect(() => {
    function handleMouseMove(e: MouseEvent) {
      const target = dragTargetRef.current
      if (!target) return
      const value = dataValueFromClientX(e.clientX)
      if (value === null) return
      const clamped = Math.min(Math.max(value, dataMin), dataMax)

      if (target === 'start') {
        positionHandle(startHandleRef.current, Math.min(clamped, end))
      } else {
        positionHandle(endHandleRef.current, Math.max(clamped, start))
      }
    }

    function handleMouseUp(e: MouseEvent) {
      const target = dragTargetRef.current
      if (!target) return
      const value = dataValueFromClientX(e.clientX)
      dragTargetRef.current = null
      if (value === null) return
      const clamped = Math.min(Math.max(value, dataMin), dataMax)

      if (target === 'start') {
        setStart(Math.min(clamped, end))
      } else {
        setEnd(Math.max(clamped, start))
      }
    }

    window.addEventListener('mousemove', handleMouseMove)
    window.addEventListener('mouseup', handleMouseUp)
    return () => {
      window.removeEventListener('mousemove', handleMouseMove)
      window.removeEventListener('mouseup', handleMouseUp)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [start, end])

  function handleConfirm() {
    if (start >= end) {
      setDiagnostics([makeDiagnostic('TRIM_START_AFTER_END')])
      return
    }
    onConfirm({ start, end })
  }

  // Deterministic +/- stepping, independent of the browser's native number
  // spinner (which was unreliable when paired with dynamic min/max bounds).
  function nudgeStart(delta: number) {
    setStart((prev) => Math.max(dataMin, Math.min(end, +(prev + delta).toFixed(3))))
  }
  function nudgeEnd(delta: number) {
    setEnd((prev) => Math.max(start, Math.min(dataMax, +(prev + delta).toFixed(3))))
  }

  return (
    <div className="trim-tool">
      <p className="import-error" style={{ color: '#ffcf6e' }}>
        {crossingCount > 1
          ? `Detected thrust rises above 5% of peak ${crossingCount} times — this usually means a pre-ignition spike or other anomaly. Drag the green lines to include only the real burn. Drag the green lines to adjust the trim range, or confirm to use the full recording.`
          : 'Drag the green lines to adjust the trim range, or confirm to use the full recording.'}
      </p>

      <div ref={wrapperRef} className="trim-chart-wrapper">
        <div ref={plotRef} style={{ width: '100%', height: '100%' }} />
        <div
          ref={startHandleRef}
          className="trim-handle"
          onMouseDown={() => { dragTargetRef.current = 'start' }}
        />
        <div
          ref={endHandleRef}
          className="trim-handle"
          onMouseDown={() => { dragTargetRef.current = 'end' }}
        />
      </div>

      <div className="mapping-row">
        <span>Start (s)</span>
        <div className="stepper">
          <button type="button" className="step-btn" onClick={() => nudgeStart(-1)}>−</button>
          <input
            type="number"
            value={start}
            onChange={(e) => {
              const v = parseFloat(e.target.value)
              if (!isNaN(v)) setStart(Math.min(Math.max(v, dataMin), end))
            }}
          />
          <button type="button" className="step-btn" onClick={() => nudgeStart(1)}>+</button>
        </div>
      </div>

      <div className="mapping-row">
        <span>End (s)</span>
        <div className="stepper">
          <button type="button" className="step-btn" onClick={() => nudgeEnd(-1)}>−</button>
          <input
            type="number"
            value={end}
            onChange={(e) => {
              const v = parseFloat(e.target.value)
              if (!isNaN(v)) setEnd(Math.max(Math.min(v, dataMax), start))
            }}
          />
          <button type="button" className="step-btn" onClick={() => nudgeEnd(1)}>+</button>
        </div>
      </div>

      <DiagnosticsPanel diagnostics={diagnostics} />

      <button onClick={handleConfirm}>Confirm Trim Range</button>
    </div>
  )
}
