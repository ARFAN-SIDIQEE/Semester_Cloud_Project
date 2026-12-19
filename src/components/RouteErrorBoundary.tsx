import { AlertTriangle, RefreshCw } from 'lucide-react';
import React from 'react';

interface RouteErrorBoundaryState {
  hasError: boolean;
  isChunkError: boolean;
  message: string;
}

export function isDynamicImportError(error: unknown): boolean {
  const text = error instanceof Error ? `${error.name} ${error.message}` : String(error ?? '');
  return (
    text.includes('Failed to fetch dynamically imported module') ||
    text.includes('Importing a module script failed') ||
    text.includes('ChunkLoadError') ||
    text.includes('Loading chunk')
  );
}

export class RouteErrorBoundary extends React.Component<
  { children: React.ReactNode },
  RouteErrorBoundaryState
> {
  state: RouteErrorBoundaryState = {
    hasError: false,
    isChunkError: false,
    message: '',
  };

  static getDerivedStateFromError(error: unknown): RouteErrorBoundaryState {
    const chunkErr = isDynamicImportError(error);
    return {
      hasError: true,
      isChunkError: chunkErr,
      message:
        error instanceof Error
          ? error.message
          : 'An unexpected error occurred while loading this page.',
    };
  }

  componentDidCatch(error: unknown): void {
    if (isDynamicImportError(error)) {
      const key = 'menucast_chunk_reload_once';
      if (typeof window !== 'undefined' && !sessionStorage.getItem(key)) {
        sessionStorage.setItem(key, '1');
        window.location.reload();
      }
    }
  }

  private handleReload = () => {
    if (typeof window !== 'undefined') {
      sessionStorage.removeItem('menucast_chunk_reload_once');
      window.location.reload();
    }
  };

  private handleReset = () => {
    this.setState({ hasError: false, isChunkError: false, message: '' });
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="min-h-[60vh] flex items-center justify-center p-6">
        <div className="w-full max-w-md rounded-xl border border-[#E6E8EC] bg-white p-6 text-center shadow-sm">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-[#FFF2EC] text-[#D9531E]">
            <AlertTriangle className="h-5 w-5" aria-hidden="true" />
          </div>
          <h2 className="mt-4 font-display text-lg font-bold text-[#111827]">
            {this.state.isChunkError ? 'Page update available' : 'Something went wrong'}
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-[#5F6B7A]">
            {this.state.isChunkError
              ? 'This page could not be loaded because the app was updated or the connection was interrupted. Reload to continue.'
              : this.state.message}
          </p>
          <div className="mt-6 flex items-center justify-center gap-3">
            {!this.state.isChunkError && (
              <button
                type="button"
                onClick={this.handleReset}
                className="h-10 rounded-lg border border-[#E6E8EC] bg-white px-4 text-sm font-medium text-[#111827] hover:bg-[#F5F6F8] transition-colors"
              >
                Try Again
              </button>
            )}
            <button
              type="button"
              onClick={this.handleReload}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#D9531E] px-4 text-sm font-semibold text-white hover:bg-[#B84214] transition-colors"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              <span>Reload Page</span>
            </button>
          </div>
        </div>
      </div>
    );
  }
}
