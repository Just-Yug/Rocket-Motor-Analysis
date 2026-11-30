// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { act } from 'react'
import DiagnosticsPanel from '../../src/components/DiagnosticsPanel'
import ErrorBoundary from '../../src/components/ErrorBoundary'
import { makeDiagnostic } from '../../src/shared/errors'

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

describe('DiagnosticsPanel', () => {
  it('renders nothing for an empty list', () => {
    act(() => root.render(<DiagnosticsPanel diagnostics={[]} />))
    expect(container.innerHTML).toBe('')
  })

  it('renders severity, title, message, hint, and a dismiss button', () => {
    const onDismiss = vi.fn()
    const d = makeDiagnostic('FILE_EMPTY', { name: 'a.csv' }, { location: 'row 3', details: 'boom' })
    act(() => root.render(<DiagnosticsPanel diagnostics={[d]} onDismiss={onDismiss} />))
    expect(container.querySelector('.diagnostic-error')).not.toBeNull()
    expect(container.querySelector('[role="alert"]')).not.toBeNull()
    expect(container.textContent).toContain('File is empty')
    expect(container.textContent).toContain('“a.csv” contains no data.')
    expect(container.textContent).toContain('Where: row 3')
    expect(container.querySelector('details pre')?.textContent).toBe('boom')
    act(() => (container.querySelector('.diagnostic-dismiss') as HTMLButtonElement).click())
    expect(onDismiss).toHaveBeenCalledWith(0)
  })

  it('uses a non-alert role for warnings', () => {
    const d = makeDiagnostic('FILE_DUPLICATE_NAME', { name: 'a.csv' })
    act(() => root.render(<DiagnosticsPanel diagnostics={[d]} />))
    expect(container.querySelector('.diagnostic-warning[role="status"]')).not.toBeNull()
  })
})

describe('ErrorBoundary', () => {
  let shouldThrow = true
  function Bomb() {
    if (shouldThrow) throw new Error('kaboom')
    return <p id="ok">all good</p>
  }
  beforeEach(() => {
    shouldThrow = true
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  it('shows a message with details instead of a blank page, and recovers on Try again', () => {
    const onReset = vi.fn()
    act(() =>
      root.render(
        <ErrorBoundary title="Chart broke" onReset={onReset}>
          <Bomb />
        </ErrorBoundary>,
      ),
    )
    expect(container.textContent).toContain('Chart broke')
    expect(container.querySelector('details pre')?.textContent).toContain('kaboom')
    expect(container.textContent).toContain('Reload page')
    shouldThrow = false
    const tryAgain = Array.from(container.querySelectorAll('button')).find((b) => b.textContent === 'Try again')!
    act(() => tryAgain.click())
    expect(onReset).toHaveBeenCalled()
    expect(container.querySelector('#ok')?.textContent).toBe('all good')
  })

  it('compact variant has no Reload button and says the rest of the app still runs', () => {
    act(() =>
      root.render(
        <ErrorBoundary compact title="Metrics broke">
          <Bomb />
        </ErrorBoundary>,
      ),
    )
    expect(container.textContent).not.toContain('Reload page')
    expect(container.textContent).toContain('rest of the app is still running')
  })

  it('renders children untouched when nothing throws', () => {
    shouldThrow = false
    act(() =>
      root.render(
        <ErrorBoundary>
          <Bomb />
        </ErrorBoundary>,
      ),
    )
    expect(container.querySelector('#ok')).not.toBeNull()
    expect(container.querySelector('.error-boundary')).toBeNull()
  })
})
