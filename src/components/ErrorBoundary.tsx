import { Component } from 'react'
import type { ErrorInfo, ReactNode } from 'react'

interface Props {
  children: ReactNode
  /** Heading shown if something inside crashes. */
  title?: string
  /** Small inline version, for wrapping a single panel such as the chart. */
  compact?: boolean
  /** Called after the error state is cleared when the user presses "Try again". */
  onReset?: () => void
}

interface State {
  error: Error | null
  componentStack: string
  copied: boolean
}

/**
 * Catches errors thrown while rendering its children, so a failure shows a message
 * instead of a blank page. It does not catch errors thrown inside event handlers or
 * async code; those need their own try/catch (see toDiagnostic in shared/errors.ts).
 */
export default class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null, componentStack: '', copied: false }

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Unexpected error caught by ErrorBoundary:', error, info.componentStack)
    this.setState({ componentStack: info.componentStack ?? '' })
  }

  private buildReport(): string {
    const { error, componentStack } = this.state
    return [
      `Time: ${new Date().toISOString()}`,
      `Browser: ${navigator.userAgent}`,
      `Error: ${error ? `${error.name}: ${error.message}` : 'unknown'}`,
      '',
      error?.stack ?? '',
      '',
      'Component stack:',
      componentStack,
    ].join('\n')
  }

  private handleReset = (): void => {
    this.setState({ error: null, componentStack: '', copied: false })
    this.props.onReset?.()
  }

  private handleCopy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(this.buildReport())
      this.setState({ copied: true })
    } catch {
      // Clipboard not available (for example on an insecure page). The same text is
      // shown under Details, so it can still be selected and copied by hand.
      this.setState({ copied: false })
    }
  }

  render(): ReactNode {
    const { error, copied } = this.state
    const { children, title, compact } = this.props

    if (!error) return children

    return (
      <div
        className={compact ? 'error-boundary error-boundary-compact' : 'error-boundary'}
        role="alert"
      >
        <h2 className="error-boundary-title">{title ?? 'Something went wrong'}</h2>
        <p>
          {compact
            ? 'This part of the app stopped working. The rest of the app is still running.'
            : 'The app hit an unexpected problem and stopped. Reloading the page starts it again; imported tests are not saved between reloads yet.'}
        </p>
        <div className="error-boundary-actions">
          <button type="button" onClick={this.handleReset}>
            Try again
          </button>
          {!compact && (
            <button type="button" onClick={() => window.location.reload()}>
              Reload page
            </button>
          )}
          <button type="button" onClick={this.handleCopy}>
            {copied ? 'Copied' : 'Copy details'}
          </button>
        </div>
        <details className="error-boundary-details">
          <summary>Details</summary>
          <pre>{this.buildReport()}</pre>
        </details>
      </div>
    )
  }
}
