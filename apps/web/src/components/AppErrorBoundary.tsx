import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface Props {
  children: ReactNode;
}

interface State {
  failed: boolean;
}

/**
 * Last-resort UI boundary. It keeps a render failure from leaving a blank
 * page, exposes only a safe message, and offers a deliberate reload instead of
 * silently retrying in a loop.
 */
export class AppErrorBoundary extends Component<Props, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Unhandled interface error', error, info.componentStack);
  }

  render() {
    if (!this.state.failed) return this.props.children;

    return (
      <div className="sessionLoading">
        <div className="accessDenied" role="alert">
          <AlertTriangle size={26} aria-hidden="true" />
          <h1>This page could not be displayed</h1>
          <p>
            Something unexpected interrupted the interface. Your account and saved content have
            not been changed. Reload to return to a clean view.
          </p>
          <button
            type="button"
            className="sessionRetry"
            onClick={() => window.location.reload()}
          >
            <RefreshCw size={15} aria-hidden="true" />
            Reload Qonnect
          </button>
        </div>
      </div>
    );
  }
}
