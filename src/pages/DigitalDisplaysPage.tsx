import { Check, Copy, ExternalLink, Monitor, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { StatusText } from '../components/StatusText';
import { apiClient, extractApiErrorMessage } from '../services/apiClient';
import type { ApiSuccessEnvelope, DisplayPayload, Restaurant } from '../types/api';

interface DisplayDirectoryEntry {
  restaurant: Restaurant;
  display: DisplayPayload | null;
}

export function DigitalDisplaysPage() {
  const [entries, setEntries] = useState<DisplayDirectoryEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const loadDisplays = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.get<ApiSuccessEnvelope<{ items: Restaurant[] }>>('/restaurants', {
        params: { limit: 100 },
      });
      const list = res.data.data.items;

      const resolved = await Promise.all(
        list.map(async (restaurant) => {
          const canPreview =
            restaurant.status === 'ACTIVE' &&
            restaurant.subscriptionStatus === 'ACTIVE' &&
            restaurant.currentMenuVersion > 0;
          if (!canPreview) {
            return { restaurant, display: null };
          }
          try {
            const dispRes = await apiClient.get<ApiSuccessEnvelope<DisplayPayload>>(
              `/display/${restaurant.restaurantId}`,
            );
            return { restaurant, display: dispRes.data.data };
          } catch {
            return { restaurant, display: null };
          }
        }),
      );
      setEntries(resolved);
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Failed to load digital displays.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDisplays();
  }, [loadDisplays]);

  const handleCopyUrl = async (restaurantId: string) => {
    const fullUrl = `${window.location.origin}/display/${restaurantId}`;
    try {
      await navigator.clipboard.writeText(fullUrl);
      setCopiedId(restaurantId);
      setTimeout(() => setCopiedId((prev) => (prev === restaurantId ? null : prev)), 2000);
    } catch {
      // Fallback ignored if clipboard blocked
    }
  };

  if (loading) {
    return (
      <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="h-72 rounded-xl border border-slate-200 bg-white animate-pulse" />
        ))}
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-2xl border border-[#FCE8E6] bg-white p-8 text-center shadow-[0_2px_10px_rgba(17,24,39,0.03)]">
        <p className="text-sm text-[#D93025]">{error}</p>
        <button
          type="button"
          onClick={loadDisplays}
          className="mt-4 inline-flex items-center gap-2 rounded-xl bg-[#E56B4E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#D45B3E]"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          <span>Retry</span>
        </button>
      </div>
    );
  }

  if (entries.length === 0) {
    return (
      <div className="rounded-2xl border border-[#EFEFEF] bg-white p-12 text-center shadow-[0_2px_10px_rgba(17,24,39,0.03)]">
        <Monitor className="mx-auto h-8 w-8 text-[#6F767E]" />
        <p className="mt-2 text-sm font-semibold text-[#1A1D1F]">No digital displays provisioned</p>
        <p className="mt-1 text-xs text-[#6F767E]">
          Each registered restaurant automatically receives a dedicated display route such as
          /display/REST001.
        </p>
        <Link
          to="/admin/restaurants"
          className="mt-4 inline-block rounded-xl bg-[#E56B4E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#D45B3E]"
        >
          Add Restaurant
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <p className="text-xs text-slate-500">
          Each display independently polls its restaurant endpoint for version updates without
          reloading the browser.
        </p>
        <button
          type="button"
          onClick={loadDisplays}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          <span>Refresh</span>
        </button>
      </div>

      <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
        {entries.map(({ restaurant, display }) => {
          const displayPath = `/display/${restaurant.restaurantId}`;
          const isAvailable =
            restaurant.status === 'ACTIVE' && restaurant.subscriptionStatus === 'ACTIVE';
          const menuPreviewUrl = display?.menu?.imageUrl || null;

          return (
            <article
              key={restaurant.restaurantId}
              className="flex flex-col rounded-2xl border border-[#EFEFEF] bg-white shadow-[0_2px_10px_rgba(17,24,39,0.03)] overflow-hidden"
            >
              <div className="relative h-44 bg-slate-950 border-b border-slate-200 flex items-center justify-center">
                {isAvailable && menuPreviewUrl ? (
                  <img
                    src={menuPreviewUrl}
                    alt={`${restaurant.name} active display menu`}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-contain"
                  />
                ) : (
                  <div className="px-6 text-center">
                    <Monitor className="mx-auto h-6 w-6 text-slate-500" />
                    <p className="mt-2 text-xs font-medium text-slate-300">
                      {!isAvailable
                        ? 'Display Blocked (Inactive Subscription or Status)'
                        : 'Awaiting Menu Upload'}
                    </p>
                  </div>
                )}
              </div>

              <div className="flex flex-1 flex-col justify-between p-5">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold text-slate-500">
                      {restaurant.restaurantId}
                    </span>
                    <span className="font-mono text-xs text-slate-700 tabular-nums">
                      {restaurant.currentMenuVersion > 0
                        ? `v${restaurant.currentMenuVersion}`
                        : 'v0'}
                    </span>
                  </div>
                  <h3 className="mt-1 font-display text-base font-semibold text-slate-900 truncate">
                    {restaurant.name}
                  </h3>

                  <div className="mt-3 space-y-1.5 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500">Subscription</span>
                      <StatusText status={restaurant.subscriptionStatus} />
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500">Display Availability</span>
                      <StatusText
                        status={isAvailable ? 'ACTIVE' : 'INACTIVE'}
                        activeLabel="Available"
                        inactiveLabel="Blocked"
                      />
                    </div>
                  </div>

                  <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-700 truncate">
                    {displayPath}
                  </div>
                </div>

                <div className="mt-4 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleCopyUrl(restaurant.restaurantId)}
                    className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                  >
                    {copiedId === restaurant.restaurantId ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        <span>Copy URL</span>
                      </>
                    )}
                  </button>
                  <a
                    href={displayPath}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#E56B4E] px-3 py-2 text-xs font-semibold text-white hover:bg-[#D45B3E] transition-colors whitespace-nowrap"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    <span>Open Display</span>
                  </a>
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
