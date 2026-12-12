import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}
interface State {
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    // Local console only: no telemetry or external reporting.
    console.error('PlanShift error boundary', error, info.componentStack);
  }

  render() {
    if (this.state.error) {
      return (
        <div className="screen screen--narrow">
          <h1>Something went wrong on this screen</h1>
          <p className="muted">
            Your saved plans are still in this browser. Try reloading the screen. If this keeps happening, export a backup from
            Settings before clearing anything.
          </p>
          <div className="btn-row">
            <button type="button" className="btn btn-primary" onClick={() => this.setState({ error: null })}>
              Try this screen again
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => window.location.assign('/')}>
              Go to Today
            </button>
          </div>
          <p className="faint">Details are kept in this browser console only.</p>
        </div>
      );
    }
    return this.props.children;
  }
}
