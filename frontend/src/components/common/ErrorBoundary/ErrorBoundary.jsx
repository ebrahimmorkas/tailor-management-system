import { Component } from 'react';
import ErrorPage from '../../../client/components/errors/ErrorPage';
import { ServerErrorIcon } from '../../../client/components/errors/icons';

/**
 * Catches an error thrown while rendering anything inside it, so one broken
 * screen shows a clear error instead of a blank (crashed) page. The error's
 * own message - and in development the component stack - is shown so it can
 * be investigated straight away.
 *
 * Give it a resetKey that changes when the user moves on (e.g. the current
 * page path): the boundary clears itself and renders its children again.
 *
 * @param {Object} props
 * @param {React.ReactNode} props.children
 * @param {*} [props.resetKey] - When this changes, a caught error is cleared.
 * @param {string} [props.homePath] - Where "Go Home" goes. Default '/admin'.
 * @param {boolean} [props.fullScreen] - Cover the whole screen (top-level use).
 */
class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null, componentStack: '' };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    // Visible in the browser console with the full stack.
    console.error('[ErrorBoundary] A screen crashed while rendering:', error, info?.componentStack);
    this.setState({ componentStack: info?.componentStack || '' });
  }

  componentDidUpdate(prevProps) {
    if (this.state.error && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ error: null, componentStack: '' });
    }
  }

  render() {
    const { error, componentStack } = this.state;
    const { children, homePath = '/admin', fullScreen = false } = this.props;
    if (!error) return children;

    const message = error?.message || String(error);
    return (
      <div className={fullScreen ? 'min-h-screen bg-white' : ''} role="alert">
        <ErrorPage
          icon={<ServerErrorIcon />}
          code="Error"
          title="This screen could not be shown"
          description="Something on this page failed while loading. The details below say what went wrong."
          primaryAction={{ label: 'Try Again', onClick: () => this.setState({ error: null, componentStack: '' }) }}
          secondaryAction={{ label: 'Go Home', onClick: () => { window.location.href = homePath; } }}
        />
        <div className="-mt-8 pb-12 px-4 max-w-xl mx-auto">
          <pre className="text-left text-xs whitespace-pre-wrap break-words rounded-lg bg-slate-100 text-slate-700 p-3">
            {message}
            {import.meta.env.DEV && componentStack ? `\n${componentStack.trim()}` : ''}
          </pre>
        </div>
      </div>
    );
  }
}

export default ErrorBoundary;
