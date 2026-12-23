import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error.message || 'An unexpected interface error occurred.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('ErrorBoundary caught error:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#0D0F13] text-[#F3F4F6] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-[#171A22] border border-white/10 rounded-2xl p-8 text-center space-y-4">
            <h1 className="font-display text-3xl font-semibold">Something went wrong</h1>
            <p className="text-xs text-[#9CA3AF] break-words">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-5 py-2.5 text-xs font-semibold text-[#0D0F13] bg-[#10B981] hover:bg-[#34D399] rounded-xl"
            >
              Reload Vortex Premium Market
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
