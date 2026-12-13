import React from 'react';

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
    return {
      hasError: true,
      message: error.message || 'An unexpected application error occurred.',
    };
  }

  override render() {
    if (this.state.hasError) {
      let parsedSummary = this.state.message;
      try {
        const parsed = JSON.parse(this.state.message) as { error?: string; path?: string };
        if (parsed.error) {
          parsedSummary = `${parsed.error}${parsed.path ? ` (${parsed.path})` : ''}`;
        }
      } catch {
        // plain text error
      }

      return (
        <div className="min-h-screen bg-[#FAF8F5] text-[#141413] flex items-center justify-center p-6">
          <div className="max-w-lg w-full border border-[#E8E2D9] bg-white p-8">
            <p className="text-xs uppercase tracking-[0.2em] text-[#7A746B] mb-2">
              SEVRANE · System Notice
            </p>
            <h1 className="font-display text-3xl font-medium mb-3">
              Unable to complete request
            </h1>
            <p className="text-sm text-[#5C574F] leading-relaxed mb-6">{parsedSummary}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-6 py-2.5 bg-[#141413] text-[#FAF8F5] text-xs tracking-wider uppercase hover:bg-[#2C2B29] transition-colors cursor-pointer"
            >
              Reload Storefront
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
