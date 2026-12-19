import { CheckCircle2, RefreshCw, WifiOff } from 'lucide-react';
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { subscribeNetworkStatus } from '../services/apiClient';

interface NetworkContextValue {
  isOffline: boolean;
  checking: boolean;
  reconnectTick: number;
  checkConnection: () => Promise<boolean>;
}

const NetworkContext = createContext<NetworkContextValue>({
  isOffline: false,
  checking: false,
  reconnectTick: 0,
  checkConnection: async () => true,
});

export function useNetworkStatus(): NetworkContextValue {
  return useContext(NetworkContext);
}

export function NetworkStatusProvider({ children }: { children: React.ReactNode }) {
  const [isOffline, setIsOffline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? !navigator.onLine : false,
  );
  const [checking, setChecking] = useState(false);
  const [showRestored, setShowRestored] = useState(false);
  const [reconnectTick, setReconnectTick] = useState(0);
  const wasOfflineRef = useRef<boolean>(isOffline);
  const restoredTimerRef = useRef<number | null>(null);

  const setOfflineState = useCallback((offline: boolean) => {
    setIsOffline((prev) => {
      if (prev === offline) return prev;
      if (prev && !offline) {
        setShowRestored(true);
        setReconnectTick((t) => t + 1);
        if (restoredTimerRef.current) {
          window.clearTimeout(restoredTimerRef.current);
        }
        restoredTimerRef.current = window.setTimeout(() => {
          setShowRestored(false);
        }, 3500);
      } else if (offline) {
        setShowRestored(false);
      }
      wasOfflineRef.current = offline;
      return offline;
    });
  }, []);

  const checkConnection = useCallback(async (): Promise<boolean> => {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setOfflineState(true);
      return false;
    }
    setChecking(true);
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 5000);
    try {
      const res = await fetch('/api/v1/health?scope=db', {
        method: 'GET',
        cache: 'no-store',
        signal: controller.signal,
      });
      if (res.ok || res.status < 500) {
        setOfflineState(false);
        return true;
      }
      setOfflineState(true);
      return false;
    } catch {
      setOfflineState(true);
      return false;
    } finally {
      window.clearTimeout(timeout);
      setChecking(false);
    }
  }, [setOfflineState]);

  useEffect(() => {
    const handleOffline = () => setOfflineState(true);
    const handleOnline = () => {
      checkConnection();
    };

    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);
    const unsubscribeApi = subscribeNetworkStatus((offline) => {
      setOfflineState(offline);
    });

    return () => {
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
      unsubscribeApi();
      if (restoredTimerRef.current) {
        window.clearTimeout(restoredTimerRef.current);
      }
    };
  }, [checkConnection, setOfflineState]);

  // Periodically check while offline so recovery happens automatically
  useEffect(() => {
    if (!isOffline) return;
    const interval = window.setInterval(() => {
      if (typeof navigator !== 'undefined' && navigator.onLine) {
        checkConnection();
      }
    }, 6000);
    return () => window.clearInterval(interval);
  }, [isOffline, checkConnection]);

  return (
    <NetworkContext.Provider value={{ isOffline, checking, reconnectTick, checkConnection }}>
      {children}

      {showRestored && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 left-1/2 z-[90] -translate-x-1/2 flex items-center gap-2 rounded-full bg-[#111827] px-4 py-2.5 text-xs font-semibold text-white shadow-xl border border-white/10"
        >
          <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" aria-hidden="true" />
          <span>Back online — connection restored</span>
        </div>
      )}
    </NetworkContext.Provider>
  );
}

interface NoInternetViewProps {
  compact?: boolean;
  onRetry?: () => void;
}

export function NoInternetView({ compact = false, onRetry }: NoInternetViewProps) {
  const { checking, checkConnection } = useNetworkStatus();

  const handleRetry = async () => {
    const ok = await checkConnection();
    if (ok && onRetry) {
      onRetry();
    }
  };

  return (
    <div
      role="alert"
      aria-live="assertive"
      className={`flex flex-col items-center justify-center text-center ${
        compact
          ? 'min-h-[52vh] rounded-xl border border-[#E6E8EC] bg-white px-6 py-12'
          : 'min-h-screen bg-[#F5F6F8] px-6 py-16'
      }`}
    >
      <div className="relative flex h-20 w-20 items-center justify-center rounded-full bg-[#F5F6F8] border border-[#E6E8EC]">
        <WifiOff className="h-9 w-9 text-[#5F6B7A]" strokeWidth={1.75} aria-hidden="true" />
      </div>

      <h2 className="mt-6 font-display text-2xl font-bold tracking-tight text-[#111827]">
        No internet connection
      </h2>
      <p className="mt-2 max-w-sm text-sm leading-relaxed text-[#5F6B7A]">
        You&apos;re currently offline. Check your Wi-Fi or mobile data connection, then try again.
      </p>

      <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
        <button
          type="button"
          onClick={handleRetry}
          disabled={checking}
          className="inline-flex h-11 items-center gap-2 rounded-lg bg-[#D9531E] px-6 text-sm font-semibold text-white hover:bg-[#B84214] transition-colors disabled:opacity-60"
        >
          <RefreshCw className={`h-4 w-4 ${checking ? 'animate-spin' : ''}`} aria-hidden="true" />
          <span>{checking ? 'Checking...' : 'Try Again'}</span>
        </button>
      </div>

      <div className="mt-8 border-t border-[#E6E8EC] pt-5 text-xs text-[#5F6B7A] space-y-1">
        <p className="font-semibold text-[#111827]">Try these quick checks</p>
        <p>Check your Wi-Fi router or modem · Switch networks · Verify airplane mode is off</p>
      </div>
    </div>
  );
}
