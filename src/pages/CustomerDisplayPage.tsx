import {
  AlertTriangle,
  FileImage,
  Lock,
  Monitor,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  UtensilsCrossed,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { NoInternetView, useNetworkStatus } from '../components/NoInternetState';
import { apiClient, extractApiErrorMessage } from '../services/apiClient';
import type {
  ApiSuccessEnvelope,
  DisplayPayload,
  DisplayTheme,
  DisplayVersionPayload,
} from '../types/api';
import { formatTimestamp } from '../validators/clientValidators';

function formatMoney(amount: number, currency = 'USD'): string {
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency: currency.toUpperCase(),
      minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${currency} ${amount.toFixed(2)}`;
  }
}

const THEME_STYLES: Record<
  DisplayTheme,
  {
    root: string;
    scrim: string;
    header: string;
    title: string;
    muted: string;
    card: string;
    price: string;
    accent: string;
    chip: string;
    chipActive: string;
  }
> = {
  dark: {
    root: 'bg-[#090D16] text-white',
    scrim: 'from-[#090D16]/85 via-[#090D16]/75 to-[#090D16]/90',
    header: 'border-white/10 bg-[#090D16]/75 backdrop-blur-md',
    title: 'text-white',
    muted: 'text-slate-300',
    card: 'border-white/10 bg-[#0F172A]/80 backdrop-blur-md',
    price: 'text-[#FDBA74]',
    accent: 'text-[#FDBA74]',
    chip: 'border-white/15 bg-white/5 text-slate-200 hover:bg-white/10',
    chipActive: 'border-[#D9531E] bg-[#D9531E] text-white',
  },
  warm: {
    root: 'bg-[#1A110C] text-[#FEF3C7]',
    scrim: 'from-[#1A110C]/85 via-[#1A110C]/75 to-[#1A110C]/92',
    header: 'border-amber-200/15 bg-[#1A110C]/75 backdrop-blur-md',
    title: 'text-[#FFFBEB]',
    muted: 'text-amber-100/75',
    card: 'border-amber-200/15 bg-[#261811]/82 backdrop-blur-md',
    price: 'text-[#F59E0B]',
    accent: 'text-[#F59E0B]',
    chip: 'border-amber-200/20 bg-amber-950/40 text-amber-100 hover:bg-amber-900/50',
    chipActive: 'border-[#D97706] bg-[#D97706] text-white',
  },
  light: {
    root: 'bg-[#F8FAFC] text-[#0F172A]',
    scrim: 'from-[#F8FAFC]/88 via-[#F8FAFC]/82 to-[#F8FAFC]/92',
    header: 'border-slate-200/80 bg-white/85 backdrop-blur-md',
    title: 'text-[#0F172A]',
    muted: 'text-slate-600',
    card: 'border-slate-200/90 bg-white/92 backdrop-blur-sm shadow-sm',
    price: 'text-[#D9531E]',
    accent: 'text-[#D9531E]',
    chip: 'border-slate-200 bg-white/80 text-slate-700 hover:bg-white',
    chipActive: 'border-[#D9531E] bg-[#D9531E] text-white',
  },
};

export function CustomerDisplayPage() {
  const { restaurantId = '' } = useParams<{ restaurantId: string }>();
  const { isOffline } = useNetworkStatus();
  const normalizedId = restaurantId.toUpperCase().trim();

  const [displayData, setDisplayData] = useState<DisplayPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pollingIntervalMs, setPollingIntervalMs] = useState<number>(5000);
  const [justUpdated, setJustUpdated] = useState(false);
  const [activeCategoryId, setActiveCategoryId] = useState<string>('ALL');
  const [viewLegacyBoard, setViewLegacyBoard] = useState(false);

  const currentVersionRef = useRef<number>(0);
  const currentDynamicVersionRef = useRef<number>(0);
  const currentAvailableRef = useRef<boolean | null>(null);
  const currentReasonRef = useRef<string | null>(null);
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
      const prevDynamicVersion = currentDynamicVersionRef.current;
      const nextVersion = payload.menu?.version ?? 0;
      const nextDynamicVersion = payload.dynamicMenuVersion ?? 0;

      currentVersionRef.current = nextVersion;
      currentDynamicVersionRef.current = nextDynamicVersion;
      currentAvailableRef.current = payload.available;
      currentReasonRef.current = payload.reason;

      setDisplayData(payload);
      setPollingIntervalMs(payload.pollingIntervalMs || 5000);
      setError(null);

      if (
        (prevVersion > 0 && nextVersion > prevVersion) ||
        (prevDynamicVersion > 0 && nextDynamicVersion > prevDynamicVersion)
      ) {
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
    currentDynamicVersionRef.current = 0;
    currentAvailableRef.current = null;
    currentReasonRef.current = null;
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
        const dynamicVersionChanged =
          (latest.dynamicMenuVersion ?? 0) !== currentDynamicVersionRef.current;
        const availabilityChanged = latest.available !== currentAvailableRef.current;
        const reasonChanged =
          Boolean(latest.reason) && latest.reason !== currentReasonRef.current;

        if (versionChanged || dynamicVersionChanged || availabilityChanged || reasonChanged) {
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

  const groupedCategories = useMemo(() => {
    const cats = displayData?.categories || [];
    const items = displayData?.dynamicItems || [];
    const byCat = new Map<string, typeof items>();

    for (const item of items) {
      const list = byCat.get(item.categoryId) || [];
      list.push(item);
      byCat.set(item.categoryId, list);
    }

    return cats
      .map((cat) => ({
        ...cat,
        items: (byCat.get(cat.id) || []).sort((a, b) => a.sortOrder - b.sortOrder),
      }))
      .filter((cat) => cat.items.length > 0);
  }, [displayData]);

  const visibleCategories = useMemo(() => {
    if (activeCategoryId === 'ALL') return groupedCategories;
    return groupedCategories.filter((c) => c.id === activeCategoryId);
  }, [groupedCategories, activeCategoryId]);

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

  if (isOffline && !displayData) {
    return (
      <NoInternetView
        onRetry={() => {
          setLoading(true);
          fetchFullDisplay();
        }}
      />
    );
  }

  if (error || !displayData) {
    return (
      <main className="min-h-screen w-full bg-[#090D16] text-slate-100 flex flex-col items-center justify-center p-8 text-center">
        <div className="max-w-md rounded-2xl border border-slate-800 bg-slate-900/80 p-8">
          <AlertTriangle className="mx-auto h-10 w-10 text-amber-400" />
          <h1 className="mt-4 font-display text-xl font-bold text-white">Display Unavailable</h1>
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
    const isExpired = displayData.reason === 'SUBSCRIPTION_EXPIRED';
    return (
      <main className="min-h-screen w-full bg-[#090D16] text-slate-100 flex flex-col items-center justify-center p-8 text-center">
        <div className="max-w-lg rounded-2xl border border-slate-800 bg-slate-900/90 p-10 shadow-2xl">
          {isExpired ? (
            <ShieldAlert className="mx-auto h-12 w-12 text-red-400" />
          ) : (
            <Lock className="mx-auto h-10 w-10 text-red-400" />
          )}
          <p className="mt-4 font-mono text-xs font-semibold tracking-wider text-slate-400">
            {displayData.restaurantId}
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold text-white">
            {displayData.restaurantName}
          </h1>
          {isExpired && (
            <p className="mt-3 inline-flex rounded-full border border-red-500/40 bg-red-500/15 px-3.5 py-1 text-xs font-semibold text-red-300">
              Subscription Expired
            </p>
          )}
          <p className="mt-4 text-sm leading-relaxed text-slate-300">
            {isExpired
              ? 'This restaurant’s subscription has expired and its public digital menu display is temporarily disabled. Service will resume automatically once the administrator renews the subscription.'
              : displayData.reason === 'SUBSCRIPTION_INACTIVE'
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

  const hasDynamicItems = groupedCategories.length > 0;
  const hasLegacyBoard = Boolean(displayData.menu);
  const showLegacy = (!hasDynamicItems && hasLegacyBoard) || (viewLegacyBoard && hasLegacyBoard);

  if (!hasDynamicItems && !hasLegacyBoard) {
    const bgUrl = displayData.profile?.backgroundImageUrl;
    return (
      <main className="relative min-h-screen w-full overflow-hidden bg-[#090D16] text-slate-100 flex flex-col items-center justify-center p-8 text-center">
        {bgUrl && (
          <>
            <img
              src={bgUrl}
              alt={displayData.restaurantName}
              referrerPolicy="no-referrer"
              className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-30"
            />
            <div className="pointer-events-none absolute inset-0 bg-[#090D16]/70" />
          </>
        )}
        <div className="relative max-w-lg rounded-2xl border border-slate-800 bg-slate-900/90 p-10">
          <Monitor className="mx-auto h-10 w-10 text-slate-400" />
          <p className="mt-4 font-mono text-xs font-semibold tracking-wider text-slate-400">
            {displayData.restaurantId}
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold text-white">
            {displayData.restaurantName}
          </h1>
          <p className="mt-3 text-sm text-slate-300">
            Display screen is online and awaiting menu items or a menu board upload.
          </p>
          <p className="mt-6 font-mono text-xs text-slate-500">
            Auto-checking every {Math.round(pollingIntervalMs / 1000)}s
          </p>
        </div>
      </main>
    );
  }

  // Legacy Full-Screen S3 Menu Board View
  if (showLegacy && displayData.menu) {
    return (
      <main className="relative h-screen w-screen overflow-hidden bg-[#05080F] text-white flex flex-col">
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
            {hasDynamicItems && (
              <button
                type="button"
                onClick={() => setViewLegacyBoard(false)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/20 bg-white/10 px-2.5 py-1 font-sans text-xs font-semibold text-white hover:bg-white/20"
              >
                <UtensilsCrossed className="h-3.5 w-3.5" />
                <span>Interactive Menu</span>
              </button>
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

  // Dynamic Digital Menu Display View
  const themeKey: DisplayTheme = displayData.profile?.displayTheme || 'dark';
  const theme = THEME_STYLES[themeKey] || THEME_STYLES.dark;
  const bgUrl = displayData.profile?.backgroundImageUrl;

  return (
    <main className={`relative min-h-screen w-full overflow-x-hidden ${theme.root}`}>
      {/* Custom Restaurant Background Layer */}
      {bgUrl && (
        <div className="pointer-events-none fixed inset-0 z-0" aria-hidden="true">
          <img
            src={bgUrl}
            alt=""
            referrerPolicy="no-referrer"
            className="h-full w-full object-cover"
          />
          <div className={`absolute inset-0 bg-gradient-to-b ${theme.scrim}`} />
        </div>
      )}

      {/* Header */}
      <header className={`sticky top-0 z-20 border-b ${theme.header}`}>
        <div className="mx-auto max-w-[1440px] px-5 py-4 sm:px-8 flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2.5">
              <span className={`font-mono text-[11px] font-semibold uppercase tracking-widest ${theme.accent}`}>
                {displayData.restaurantId}
              </span>
              {justUpdated && (
                <span className="rounded-md bg-emerald-500/20 px-2 py-0.5 text-[11px] font-semibold text-emerald-400">
                  Menu Updated
                </span>
              )}
            </div>
            <h1 className={`font-display text-2xl sm:text-3xl font-bold tracking-tight ${theme.title}`}>
              {displayData.restaurantName}
            </h1>
            {displayData.profile?.tagline && (
              <p className={`mt-0.5 text-xs sm:text-sm ${theme.muted}`}>
                {displayData.profile.tagline}
              </p>
            )}
          </div>

          <div className="flex items-center gap-2.5">
            {hasLegacyBoard && (
              <button
                type="button"
                onClick={() => setViewLegacyBoard(true)}
                className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors ${theme.chip}`}
              >
                <FileImage className="h-3.5 w-3.5" />
                <span>Menu Board</span>
              </button>
            )}
          </div>
        </div>

        {/* Category Filter Strip */}
        {groupedCategories.length > 1 && (
          <div className="mx-auto max-w-[1440px] px-5 pb-3.5 sm:px-8 flex items-center gap-2 overflow-x-auto">
            <button
              type="button"
              onClick={() => setActiveCategoryId('ALL')}
              className={`shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                activeCategoryId === 'ALL' ? theme.chipActive : theme.chip
              }`}
            >
              All Categories
            </button>
            {groupedCategories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setActiveCategoryId(cat.id)}
                className={`shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                  activeCategoryId === cat.id ? theme.chipActive : theme.chip
                }`}
              >
                {cat.name}
              </button>
            ))}
          </div>
        )}
      </header>

      {/* Menu Body */}
      <div className="relative z-10 mx-auto max-w-[1440px] px-5 py-8 sm:px-8 space-y-10">
        {displayData.profile?.description && (
          <p className={`max-w-3xl text-sm leading-relaxed ${theme.muted}`}>
            {displayData.profile.description}
          </p>
        )}

        {visibleCategories.map((category) => (
          <section key={category.id} className="space-y-4">
            <div className="border-b border-current/10 pb-2.5">
              <h2 className={`font-display text-xl sm:text-2xl font-bold tracking-tight ${theme.title}`}>
                {category.name}
              </h2>
              {category.description && (
                <p className={`mt-1 text-xs sm:text-sm ${theme.muted}`}>{category.description}</p>
              )}
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {category.items.map((item) => (
                <article
                  key={item.id}
                  className={`flex overflow-hidden rounded-2xl border transition-transform ${theme.card}`}
                >
                  {item.imageUrl ? (
                    <div className="relative w-28 sm:w-36 shrink-0 overflow-hidden bg-black/20">
                      <img
                        src={item.imageUrl}
                        alt={item.name}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                      {item.featured && (
                        <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-md bg-[#D9531E] px-1.5 py-0.5 text-[10px] font-bold text-white">
                          <Sparkles className="h-2.5 w-2.5" />
                          <span>Top</span>
                        </span>
                      )}
                    </div>
                  ) : null}

                  <div className="flex flex-1 flex-col justify-between p-4 min-w-0">
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <h3 className={`font-display text-base font-bold leading-snug ${theme.title}`}>
                          {item.name}
                        </h3>
                        <span
                          className={`shrink-0 font-display text-base font-bold tabular-nums ${theme.price}`}
                        >
                          {formatMoney(item.price, item.currency)}
                        </span>
                      </div>
                      {item.description && (
                        <p className={`mt-1.5 line-clamp-2 text-xs leading-relaxed ${theme.muted}`}>
                          {item.description}
                        </p>
                      )}
                    </div>
                    {!item.imageUrl && item.featured && (
                      <div className="mt-2">
                        <span className="inline-flex items-center gap-1 rounded-md bg-[#D9531E]/90 px-2 py-0.5 text-[10px] font-bold text-white">
                          <Sparkles className="h-2.5 w-2.5" />
                          <span>Featured</span>
                        </span>
                      </div>
                    )}
                  </div>
                </article>
              ))}
            </div>
          </section>
        ))}

        <footer className={`border-t border-current/10 pt-5 flex flex-wrap items-center justify-between gap-2 text-xs ${theme.muted}`}>
          <span>{displayData.restaurantName}</span>
          <span className="font-mono tabular-nums">
            Live sync · Menu v{displayData.dynamicMenuVersion ?? 1}
          </span>
        </footer>
      </div>
    </main>
  );
}
