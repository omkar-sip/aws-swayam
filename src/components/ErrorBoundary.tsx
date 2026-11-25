import { Component, type ErrorInfo, type ReactNode } from 'react'

type Props = {
  children: ReactNode
  fallbackTitle?: string
  onReset?: () => void
}

type State = {
  hasError: boolean
  message: string
}

export default class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: '' }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message || 'Something went wrong.' }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Swayam ErrorBoundary caught:', error, info)
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          role="alert"
          style={{
            padding: '24px',
            margin: '16px auto',
            maxWidth: '420px',
            borderRadius: '20px',
            background: '#fff',
            border: '1px solid #fecaca',
            textAlign: 'center',
            color: '#1a2233',
          }}
        >
          <h2 style={{ margin: '0 0 8px', fontSize: '18px' }}>
            {this.props.fallbackTitle || 'Something went wrong'}
          </h2>
          <p style={{ margin: '0 0 16px', fontSize: '13.5px', color: '#6b7280' }}>
            {this.state.message}
          </p>
          <button
            type="button"
            className="button button-primary"
            onClick={() => {
              this.setState({ hasError: false, message: '' })
              this.props.onReset?.()
            }}
          >
            Try again
          </button>
        </div>
      )
    }
    return this.props.children
  }
}

