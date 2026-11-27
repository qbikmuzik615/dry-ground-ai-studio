import React, { useState } from 'react';
import { Download, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

export const BrandMark: React.FC<{ compact?: boolean; light?: boolean }> = ({
  compact = false,
  light = false,
}) => (
  <div className="flex items-center gap-2.5 select-none">
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 192 192"
      className={compact ? 'w-8 h-8 shrink-0' : 'w-9 h-9 shrink-0'}
      aria-hidden="true"
    >
      <rect
        width="192"
        height="192"
        rx="44"
        fill={light ? 'rgba(255,255,255,0.12)' : '#183e35'}
      />
      <path
        d="M95 128C66 113 58 86 66 57c26 4 41 22 35 52"
        fill="none"
        stroke="#d9e8cb"
        strokeWidth="11"
        strokeLinecap="round"
      />
      <path
        d="M97 126c35-20 44-45 34-77-29 10-42 31-34 57"
        fill="none"
        stroke="#d9e8cb"
        strokeWidth="11"
        strokeLinecap="round"
      />
      <path
        d="M96 144v-47"
        stroke="#d9e8cb"
        strokeWidth="10"
        strokeLinecap="round"
      />
    </svg>
    <div className="leading-tight">
      <div
        className={`font-serif-display font-semibold tracking-tight ${
          compact ? 'text-base' : 'text-lg'
        } ${light ? 'text-[#f3f6f2]' : 'text-[var(--text-primary)]'}`}
      >
        dry ground
      </div>
      {!compact && (
        <div
          className={`text-[10px] font-semibold uppercase tracking-[0.18em] ${
            light ? 'text-[#a8c2b7]' : 'text-[var(--text-muted)]'
          }`}
        >
          Recovery Housing
        </div>
      )}
    </div>
  </div>
);

export const PWAInstallButton: React.FC<{ variant?: 'compact' | 'full' }> = ({
  variant = 'compact',
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={
          variant === 'full'
            ? 'btn-primary inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm'
            : 'btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs'
        }
      >
        <Download className="w-3.5 h-3.5" />
        <span>Install App</span>
      </button>
    );
  }

  if (isIOS || variant === 'full') {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowGuide(true)}
          className={
            variant === 'full'
              ? 'btn-secondary inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm'
              : 'btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs'
          }
        >
          <Download className="w-3.5 h-3.5" />
          <span>{isIOS ? 'Install on iOS' : 'Add to Home Screen'}</span>
        </button>

        {showGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
            <div className="surface-card w-full max-w-sm p-6 shadow-xl">
              <div className="flex items-start justify-between gap-3">
                <h3 className="font-serif-display text-lg font-semibold">
                  Install Dry Ground Recovery
                </h3>
                <button
                  type="button"
                  onClick={() => setShowGuide(false)}
                  aria-label="Close install instructions"
                  className="p-1.5 rounded-lg hover:bg-[var(--bg-subtle)]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="mt-3 text-sm text-[var(--text-secondary)] leading-relaxed">
                Install this Progressive Web App on your phone or tablet for fast offline access to
                your handbook, reentry steps, and daily tools:
              </p>
              <ol className="mt-3 space-y-2 text-sm text-[var(--text-primary)] list-decimal pl-5">
                <li>
                  In Safari (iPhone/iPad), tap the <strong>Share</strong> icon in the toolbar.
                </li>
                <li>
                  Scroll down and tap <strong>Add to Home Screen</strong>.
                </li>
                <li>
                  In Chrome or Edge, open the browser menu and select{' '}
                  <strong>Install App</strong>.
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="btn-primary mt-5 w-full py-2.5 text-sm"
              >
                Got it
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-20 lg:bottom-4 left-4 z-50 flex items-center gap-2 rounded-xl bg-amber-700 px-3.5 py-2 text-xs font-medium text-white shadow-lg"
    >
      <WifiOff className="w-3.5 h-3.5" />
      <span>Offline Mode — cached handbook & views remain available.</span>
    </div>
  );
};

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false, errorMessage: '' };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, errorMessage: error?.message || 'Unexpected rendering error' };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center p-6 bg-[var(--bg-canvas)]">
          <div className="surface-card max-w-md w-full p-6 text-center space-y-4">
            <h2 className="font-serif-display text-xl font-semibold">Something went wrong</h2>
            <p className="text-sm text-[var(--text-secondary)]">{this.state.errorMessage}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="btn-primary px-5 py-2.5 text-sm"
            >
              Reload application
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
