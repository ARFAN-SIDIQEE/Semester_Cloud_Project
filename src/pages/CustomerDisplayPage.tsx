import { AlertTriangle, Lock, Monitor, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { apiClient, extractApiErrorMessage } from '../services/apiClient';
import type {
  ApiSuccessEnvelope,
  DisplayPayload,
  DisplayVersionPayload,
} from '../types/api';
import { formatTimestamp } from '../validators/clientValidators';

export function CustomerDisplayPage() {
  const { restaurantId = '' } = useParams<{ restaurantId: string }>();
  const normalizedId = restaurantId.toUpperCase().trim();

  const [displayData, setDisplayData] = useState<DisplayPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pollingIntervalMs, setPollingIntervalMs] = useState<number>(5000);
  const [justUpdated, setJustUpdated] = useState(false);

  const currentVersionRef = useRef<number>(0);
  const currentAvailableRef = useRef<boolean | null>(null);
  const isMountedRef = useRef<boolean>(true);

  const fetchFullDisplay = useCallback(async () => {
    if (!normalizedId) return;
    try {
      const res = await apiClient.get<ApiSuccessEnvelope<DisplayPayload>>(
        `/display/${encodeURIComponent(normalizedId)}`,
      );
      if (!isMountedRef.current) return;

      const payload = res.data.data;
      const prevVersion = currentVersionRef.current;
      const nextVersion = payload.menu?.version ?? 0;

      currentVersionRef.current = nextVersion;
      currentAvailableRef.current = payload.available;
      setDisplayData(payload);
      setPollingIntervalMs(payload.pollingIntervalMs || 5000);
      setError(null);

      if (prevVersion > 0 && nextVersion > prevVersion) {
        setJustUpdated(true);
        setTimeout(() => {
          if (isMountedRef.current) setJustUpdated(false);
        }, 3500);
      }
    } catch (err) {
      if (!isMountedRef.current) return;
      setError(extractApiErrorMessage(err, `Unable to load display for ${normalizedId}.`));
    } finally {
      if (isMountedRef.current) {
        setLoading(false);
      }
    }
  }, [normalizedId]);

  useEffect(() => {
    isMountedRef.current = true;
    currentVersionRef.current = 0;
    currentAvailableRef.current = null;
    setLoading(true);
    setError(null);
    fetchFullDisplay();

    return () => {
      isMountedRef.current = false;
    };
  }, [fetchFullDisplay]);

  useEffect(() => {
    if (!normalizedId) return;

    const timer = window.setInterval(async () => {
      try {
        const res = await apiClient.get<ApiSuccessEnvelope<DisplayVersionPayload>>(
          `/display/${encodeURIComponent(normalizedId)}/version`,
        );
        if (!isMountedRef.current) return;

        const latest = res.data.data;
        if (latest.pollingIntervalMs && latest.pollingIntervalMs !== pollingIntervalMs) {
          setPollingIntervalMs(latest.pollingIntervalMs);
        }

        const versionChanged = latest.version !== currentVersionRef.current;
        const availabilityChanged = latest.available !== currentAvailableRef.current;

        if (versionChanged || availabilityChanged) {
          await fetchFullDisplay();
        }
      } catch {
        // Keep last valid displayed menu visible during transient polling errors
      }
    }, pollingIntervalMs);

    return () => {
      window.clearInterval(timer);
    };
  }, [normalizedId, pollingIntervalMs, fetchFullDisplay]);

  if (loading) {
    return (
      <main className="min-h-screen w-full bg-[#090D16] text-slate-100 flex flex-col items-center justify-center p-8">
        <Monitor className="h-10 w-10 text-slate-500 animate-pulse" />
        <p className="mt-4 font-display text-lg font-semibold tracking-tight">
          Connecting Digital Display ({normalizedId || 'Unknown'})
        </p>
        <p className="mt-1 text-sm text-slate-400">Loading active menu from cloud storage...</p>
      </main>
    );
  }

  if (error || !displayData) {
    return (
      <main className="min-h-screen w-full bg-[#090D16] text-slate-100 flex flex-col items-center justify-center p-8 text-center">
        <div className="max-w-md rounded-2xl border border-slate-800 bg-slate-900/80 p-8">
          <AlertTriangle className="mx-auto h-10 w-10 text-amber-400" />
          <h1 className="mt-4 font-display text-xl font-bold text-white">
            Display Unavailable
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-300">
            {error || `No restaurant display found for identifier "${normalizedId}".`}
          </p>
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              fetchFullDisplay();
            }}
            className="mt-6 inline-flex items-center gap-2 rounded-lg bg-white px-4 py-2 text-xs font-semibold text-slate-900 hover:bg-slate-200 transition-colors"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Retry Connection</span>
          </button>
        </div>
      </main>
    );
  }

  if (!displayData.available) {
    return (
      <main className="min-h-screen w-full bg-[#090D16] text-slate-100 flex flex-col items-center justify-center p-8 text-center">
        <div className="max-w-lg rounded-2xl border border-slate-800 bg-slate-900/90 p-10">
          <Lock className="mx-auto h-10 w-10 text-red-400" />
          <p className="mt-4 font-mono text-xs font-semibold tracking-wider text-slate-400">
            {displayData.restaurantId}
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold text-white">
            {displayData.restaurantName}
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-slate-300">
            {displayData.reason === 'SUBSCRIPTION_INACTIVE'
              ? 'This restaurant’s digital menu subscription is currently inactive. Display output will resume automatically once the administrator reactivates the subscription.'
              : 'This restaurant display is currently paused by the administrator.'}
          </p>
          <p className="mt-6 font-mono text-xs text-slate-500">
            Checking status every {Math.round(pollingIntervalMs / 1000)}s
          </p>
        </div>
      </main>
    );
  }

  if (!displayData.menu) {
    return (
      <main className="min-h-screen w-full bg-[#090D16] text-slate-100 flex flex-col items-center justify-center p-8 text-center">
        <div className="max-w-lg rounded-2xl border border-slate-800 bg-slate-900/90 p-10">
          <Monitor className="mx-auto h-10 w-10 text-slate-400" />
          <p className="mt-4 font-mono text-xs font-semibold tracking-wider text-slate-400">
            {displayData.restaurantId}
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold text-white">
            {displayData.restaurantName}
          </h1>
          <p className="mt-3 text-sm text-slate-300">
            Display screen is online and awaiting the first menu upload from the administrator.
          </p>
          <p className="mt-6 font-mono text-xs text-slate-500">
            Auto-checking every {Math.round(pollingIntervalMs / 1000)}s
          </p>
        </div>
      </main>
    );
  }

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-[#05080F] text-white flex flex-col">
      {/* Subtle Top Signage Header */}
      <header className="flex items-center justify-between gap-4 border-b border-white/10 bg-[#090D16]/90 px-6 py-3 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <span className="font-mono text-xs font-semibold text-slate-400">
            {displayData.restaurantId}
          </span>
          <span aria-hidden="true" className="text-slate-600">
            ·
          </span>
          <h1 className="truncate font-display text-base sm:text-lg font-bold tracking-tight text-white">
            {displayData.restaurantName}
          </h1>
        </div>

        <div className="flex items-center gap-3 text-xs text-slate-400 font-mono tabular-nums shrink-0">
          {justUpdated && (
            <span className="text-emerald-400 font-semibold">Menu Updated</span>
          )}
          <span>v{displayData.menu.version}</span>
          <span aria-hidden="true" className="hidden sm:inline text-slate-600">
            ·
          </span>
          <span className="hidden sm:inline">
            Updated {formatTimestamp(displayData.menu.uploadedAt)}
          </span>
        </div>
      </header>

      {/* Full-Screen Responsive Menu Canvas */}
      <div className="relative flex-1 min-h-0 w-full flex items-center justify-center p-2 sm:p-4">
        <img
          key={`${displayData.restaurantId}-v${displayData.menu.version}`}
          src={displayData.menu.imageUrl}
          alt={`${displayData.restaurantName} Digital Menu v${displayData.menu.version}`}
          referrerPolicy="no-referrer"
          className="max-h-full max-w-full w-full h-full object-contain select-none"
        />
      </div>
    </main>
  );
}
