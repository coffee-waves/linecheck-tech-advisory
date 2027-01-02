import { Component, type ErrorInfo, type ReactNode } from 'react';
import { FIREBASE_PROJECT_ID, FIRESTORE_DATABASE_ID } from '../lib/firebase';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
  isQuotaError: boolean;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = {
    hasError: false,
    message: '',
    isQuotaError: false,
  };

  static getDerivedStateFromError(error: Error): State {
    const raw = error.message || 'An unexpected error occurred.';
    let readable = raw;
    try {
      const parsed = JSON.parse(raw) as { error?: string; operationType?: string };
      if (parsed.error) {
        readable = parsed.error;
      }
    } catch {
      // Non-JSON error message
    }

    const isQuotaError = readable.toLowerCase().includes('quota exceeded');
    return {
      hasError: true,
      message: readable,
      isQuotaError,
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('LineCheck ErrorBoundary caught:', error, info);
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const upgradeUrl = `https://console.firebase.google.com/project/${FIREBASE_PROJECT_ID}/firestore/databases/${FIRESTORE_DATABASE_ID}/data?openUpgradeDialog=true`;

    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F6F5F1] dark:bg-[#0F0F11] p-6">
        <div className="max-w-lg w-full bg-white dark:bg-[#17171B] border border-[#E2DFD7] dark:border-[#2B2B33] rounded-xl p-8 space-y-4">
          <h1 className="font-display text-2xl font-bold text-[#141416] dark:text-[#F5F3EE]">
            {this.state.isQuotaError
              ? 'Firestore daily quota reached'
              : 'Something went wrong'}
          </h1>
          <p className="text-sm text-stone-600 dark:text-[#D4D0C8] leading-relaxed">
            {this.state.isQuotaError
              ? 'Your Firestore free-tier daily quota has been reached and resets at midnight Pacific time.'
              : this.state.message}
          </p>
          {this.state.isQuotaError && (
            <p className="text-xs text-stone-500 dark:text-[#A6A29A]">
              You can review usage or upgrade your database plan in the{' '}
              <a
                href={upgradeUrl}
                target="_blank"
                rel="noreferrer"
                className="text-[#93560D] dark:text-[#E5AE52] underline"
              >
                Firebase Console
              </a>
              .
            </p>
          )}
          <div className="pt-2">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 text-sm font-semibold text-[#F5F3EE] bg-[#17171B] hover:bg-[#282830] dark:bg-[#D99B38] dark:hover:bg-[#E5AE52] dark:text-[#111113] rounded-lg cursor-pointer"
            >
              Reload LineCheck
            </button>
          </div>
        </div>
      </div>
    );
  }
}
