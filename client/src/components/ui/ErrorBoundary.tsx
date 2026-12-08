import { Component, type ErrorInfo, type ReactNode } from 'react'
import { AuthPage } from '../auth'
import ErrorBanner from './ErrorBanner'
import PillButton from './PillButton'

interface Props {
  children: ReactNode
}

interface State {
  hasError: boolean
}

export default class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false }

  static getDerivedStateFromError(): State {
    return { hasError: true }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Unhandled render error:', error.name, info.componentStack)
  }

  private handleReset = () => {
    this.setState({ hasError: false })
  }

  private handleReload = () => {
    window.location.reload()
  }

  render() {
    if (!this.state.hasError) return this.props.children

    return (
      <AuthPage>
        <div className="flex flex-col items-center gap-4">
          <ErrorBanner
            message="Something went wrong while rendering this page."
            onRetry={this.handleReset}
          />
          <PillButton variant="glass" onClick={this.handleReload}>
            Reload page
          </PillButton>
        </div>
      </AuthPage>
    )
  }
}
