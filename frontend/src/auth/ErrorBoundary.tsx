import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertCircle } from 'lucide-react';
import { Button, Panel } from '@/components/ui';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
    message: '',
  };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || 'An unexpected rendering error occurred.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Unhandled application error:', error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-canvas px-4 py-12">
          <Panel className="w-full max-w-md">
            <div className="flex items-start gap-3">
              <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-danger-border bg-danger-tint text-danger">
                <AlertCircle size={18} strokeWidth={1.5} aria-hidden="true" />
              </div>
              <div className="min-w-0 flex-1">
                <h1 className="text-section font-semibold text-ink">Unable to render this view</h1>
                <p className="mt-1 text-table text-secondary">{this.state.message}</p>
                <div className="mt-4 flex flex-wrap gap-2">
                  <Button variant="primary" size="sm" onClick={() => window.location.assign('/')}>
                    Return to overview
                  </Button>
                  <Button variant="secondary" size="sm" onClick={() => window.location.reload()}>
                    Reload page
                  </Button>
                </div>
              </div>
            </div>
          </Panel>
        </div>
      );
    }

    return this.props.children;
  }
}
