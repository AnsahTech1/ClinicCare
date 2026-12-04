import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, message: error.message || 'Unexpected error' };
  }

  componentDidCatch(error: Error) {
    console.error('Clinic Care OPD ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center p-6 bg-[#F0F5FF] dark:bg-[#080F1E] text-[#0B1B36] dark:text-white">
          <div className="max-w-lg w-full bg-white dark:bg-[#101C36] border border-[#D6E4FF] dark:border-[#223866] rounded-xl p-6 space-y-4">
            <div className="flex items-center gap-3 text-[#CF1322] dark:text-[#FF7875]">
              <AlertTriangle className="w-6 h-6 shrink-0" aria-hidden="true" />
              <h1 className="text-lg font-bold">Clinic Care OPD encountered an error</h1>
            </div>
            <p className="text-sm text-[#526484] dark:text-[#9AB0D4] break-words">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 rounded-lg bg-[#1668DC] hover:bg-[#1D74F5] text-white text-sm font-medium cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" aria-hidden="true" />
              <span>Reload Application</span>
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
