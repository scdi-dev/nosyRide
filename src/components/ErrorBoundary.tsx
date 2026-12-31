import {Component, type ErrorInfo, type ReactNode} from 'react';
import {formatUserError} from '../utils/errorMessages';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {hasError: false, message: ''};

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: formatUserError(
        error,
        'Une erreur inattendue est survenue. Veuillez recharger la page.',
      ),
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('nosyRide ErrorBoundary:', error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-dvh items-center justify-center bg-[#F4F7F8] p-6">
          <div className="w-full max-w-md rounded-3xl border border-[#DCE6E9] bg-white p-6 text-center shadow-sm">
            <h1 className="font-display text-xl font-bold text-[#0F2027]">
              Une erreur est survenue
            </h1>
            <p className="mt-2 break-words text-sm text-[#51666F]">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-5 min-h-[46px] w-full rounded-xl bg-[#0E7C94] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#0A5D6F]"
            >
              Recharger l’application
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
