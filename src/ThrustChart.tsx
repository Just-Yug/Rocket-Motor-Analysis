import { useEffect, useRef } from 'react'
import Plotly from 'plotly.js-dist-min'
import type { Test } from './types'
import { applyTrim } from './utils'
import { downsampleView, MAX_PLOT_POINTS } from './analysis/downsample'

interface ThrustChartProps {
  test: Test
}

// Plotly adds event methods to the element it draws in.
type PlotlyDiv = HTMLDivElement & {
  on?: (event: string, handler: (data: Record<string, unknown>) => void) => void
  removeAllListeners?: (event: string) => void
}

export default function ThrustChart({ test }: ThrustChartProps) {
  const plotRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const el = plotRef.current as PlotlyDiv | null
    if (!el) return

    const { time, thrust } = applyTrim(test.time, test.thrust, test.trimRange)
    // Long recordings are thinned for drawing (metrics still use every sample).
    const overview = downsampleView(time, thrust, MAX_PLOT_POINTS)

    const trace: Partial<Plotly.PlotData> = {
      x: overview.x,
      y: overview.y,
      type: 'scatter',
      mode: 'lines',
      line: { color: '#6ea8ff', width: 2 },
      name: test.name,
    }

    const layout: Partial<Plotly.Layout> = {
      paper_bgcolor: '#1c1f26',
      plot_bgcolor: '#1c1f26',
      font: { color: '#e8e9ee' },
      margin: { t: 20, r: 20, b: 50, l: 60 },
      xaxis: {
        title: { text: 'Time (s)' },
        gridcolor: '#33384a',
        zeroline: false,
        showspikes: true,
        spikemode: 'across',
        spikethickness: 1,
        spikedash: 'dot',
        spikecolor: '#9aa0b0',
      },
      yaxis: {
        title: { text: 'Thrust (N)' },
        gridcolor: '#33384a',
        zeroline: false,
        showspikes: true,
        spikemode: 'across',
        spikethickness: 1,
        spikedash: 'dot',
        spikecolor: '#9aa0b0',
      },
      hovermode: 'closest',
      hoverlabel: {
        bgcolor: 'rgba(0,0,0,0)',
        bordercolor: '#e8e9ee',
        font: { color: '#e8e9ee' },
      },
      autosize: true,
    }

    Plotly.react(el, [trace], layout, {
      responsive: true,
      displaylogo: false,
    })

    // Zooming in draws the full detail of the visible part again; zooming out goes back
    // to the overview.
    let timer: ReturnType<typeof setTimeout> | undefined
    const onRelayout = (e: Record<string, unknown>) => {
      let range: { min: number; max: number } | null
      const r0 = e['xaxis.range[0]']
      const r1 = e['xaxis.range[1]']
      const pair = e['xaxis.range']
      if (typeof r0 === 'number' && typeof r1 === 'number') range = { min: r0, max: r1 }
      else if (Array.isArray(pair) && pair.length === 2) range = { min: Number(pair[0]), max: Number(pair[1]) }
      else if (e['xaxis.autorange'] === true) range = null
      else return
      clearTimeout(timer)
      timer = setTimeout(() => {
        const view = range ? downsampleView(time, thrust, MAX_PLOT_POINTS, range) : overview
        Plotly.restyle(el, { x: [view.x], y: [view.y] } as unknown as Partial<Plotly.PlotData>, [0])
      }, 120)
    }
    if (typeof el.on === 'function') {
      el.removeAllListeners?.('plotly_relayout')
      el.on('plotly_relayout', onRelayout)
    }
    return () => {
      clearTimeout(timer)
      el.removeAllListeners?.('plotly_relayout')
    }
  }, [test])

  return <div ref={plotRef} style={{ width: '100%', height: '100%' }} />
}
