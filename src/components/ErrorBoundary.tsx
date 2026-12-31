import { Component, type ErrorInfo, type ReactNode } from 'react'
import { RotateCcw, AlertTriangle } from 'lucide-react'

interface Props {
  children: ReactNode
}

interface State {
  hasError: boolean
  message: string
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: '' }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || 'An unexpected rendering issue occurred.',
    }
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Aurora AI Camera boundary caught error:', error, info)
  }

  handleReset = () => {
    this.setState({ hasError: false, message: '' })
    window.location.reload()
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex h-[100dvh] w-full flex-col items-center justify-center bg-[#070D1A] px-6 text-center text-white">
          <div className="mb-5 flex h-16 w-16 items-center justify-center rounded-2xl border border-[#38BDF8]/25 bg-[#142038]">
            <AlertTriangle className="h-8 w-8 text-[#38BDF8]" strokeWidth={1.75} />
          </div>
          <h1 className="font-display mb-2 text-2xl font-semibold tracking-tight">
            Aurora encountered a hiccup
          </h1>
          <p className="mb-6 max-w-sm text-sm leading-relaxed text-slate-400">
            {this.state.message} Your saved photos remain safely stored on this device.
          </p>
          <button
            type="button"
            onClick={this.handleReset}
            className="inline-flex items-center gap-2 rounded-full bg-[#38BDF8] px-6 py-3 text-sm font-semibold text-[#070D1A] transition hover:bg-[#7DD3FC] active:scale-95"
          >
            <RotateCcw className="h-4 w-4" strokeWidth={1.75} />
            Reload Aurora
          </button>
        </div>
      )
    }
    return this.props.children
  }
}
