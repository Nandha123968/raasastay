import { Component, ErrorInfo, ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error instanceof Error ? error.message : 'Unexpected application error.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Raasa Stays ErrorBoundary caught:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#0B0D0C] text-[#F4F0E8] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-[#121614] border border-[#C6A156]/40 p-7 shadow-2xl">
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#DFC07C] mb-1.5">
              Raasa Stays
            </p>
            <h1 className="font-display text-2xl font-semibold text-[#F4F0E8] mb-3">
              Something went wrong
            </h1>
            <p className="text-sm text-[#B8B2A6] mb-6 break-words leading-relaxed">
              Please reload the page to restore your session cleanly.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-5 py-2.5 bg-[#DFC07C] hover:bg-[#EAD092] text-[#0B0D0C] text-xs font-semibold uppercase tracking-[0.14em] transition-colors cursor-pointer"
            >
              Reload Site
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
