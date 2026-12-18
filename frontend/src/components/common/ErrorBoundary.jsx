import { Component } from 'react';

export default class ErrorBoundary extends Component {
  state = { error: null };

  static getDerivedStateFromError(error) { return { error }; }

  componentDidUpdate(prev) { if (prev.resetKey !== this.props.resetKey && this.state.error) this.setState({ error: null }); }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div role="alert" className="page py-24 text-center">
        <h1 className="h-section">Something went wrong</h1>
        <p className="mt-3 text-sm text-muted">The page could not be displayed. Reloading usually fixes this.</p>
        <button type="button" className="btn-primary mt-6" onClick={() => window.location.reload()}>Reload page</button>
      </div>
    );
  }
}
