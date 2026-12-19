import { Component, type ErrorInfo, type ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

/**
 * Production React Error Boundary with graceful recovery:
 * prevents blank screens from unexpected runtime errors and lets users
 * retry rendering or reset corrupted localStorage state cleanly.
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
    errorMessage: '',
  };

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    const message =
      error instanceof Error && error.message
        ? error.message
        : 'An unexpected rendering error occurred.';
    return { hasError: true, errorMessage: message };
  }

  componentDidCatch(_error: unknown, _info: ErrorInfo): void {
    // Error captured into fallback UI state without noisy console output
  }

  private handleRetry = () => {
    this.setState({ hasError: false, errorMessage: '' });
  };

  private handleResetAndReload = () => {
    try {
      window.localStorage.removeItem('iv300_theme_perf_v2');
      window.localStorage.removeItem('iv300_desktop_cfg_v2');
      window.localStorage.removeItem('iv300_apk_preview_v2');
      window.localStorage.removeItem('iv300.ps5SfxEnabled');
    } catch {
      // Ignore restricted storage environments
    }
    window.location.reload();
  };

  render(): ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="min-h-screen flex items-center justify-center p-6 bg-[#04060A] text-[#F2F5F8]">
        <div
          role="alert"
          className="w-full max-w-md rounded-[10px] border border-white/20 bg-[#0A0E16] p-6 space-y-4 shadow-2xl"
        >
          <div className="space-y-1">
            <div className="font-mono text-[10px] tracking-[0.16em] uppercase text-[#9AA3AE]">
              IV300 CONVERTER · RECOVERY MODE
            </div>
            <h1 className="text-lg font-medium text-white">
              Something went wrong while rendering the interface
            </h1>
            <p className="text-xs text-[#9AA3AE] leading-relaxed">
              Your downloads and converter configuration are safe. Retry below or reset saved UI preferences to restore default settings.
            </p>
          </div>
          {this.state.errorMessage && (
            <div className="rounded-[6px] border border-white/15 bg-black/50 p-3 font-mono text-[11px] text-[#FFB000] break-words">
              {this.state.errorMessage}
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={this.handleRetry}
              className="px-4 py-2 rounded-[6px] bg-white text-[#040507] text-xs font-semibold uppercase tracking-[0.08em] cursor-pointer"
            >
              Try Again
            </button>
            <button
              type="button"
              onClick={this.handleResetAndReload}
              className="px-4 py-2 rounded-[6px] border border-white/25 bg-[#121722] text-[#F2F5F8] text-xs font-mono uppercase tracking-[0.06em] cursor-pointer"
            >
              Reset Preferences &amp; Reload
            </button>
          </div>
        </div>
      </div>
    );
  }
}
