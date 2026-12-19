import {
  Check,
  Copy,
  ExternalLink,
  FileImage,
  Monitor,
  QrCode,
  RefreshCw,
} from 'lucide-react';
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
      // Clipboard blocked
    }
  };

  if (loading) {
    return (
      <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="h-80 rounded-xl border border-[#E6E8EC] bg-white animate-pulse" />
        ))}
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-xl border border-red-200 bg-white p-8 text-center">
        <p className="text-sm font-medium text-[#B91C1C]">{error}</p>
        <button
          type="button"
          onClick={loadDisplays}
          className="mt-4 inline-flex h-10 items-center gap-2 rounded-lg bg-[#D9531E] px-4 text-xs font-semibold text-white hover:bg-[#B84214]"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          <span>Retry</span>
        </button>
      </div>
    );
  }

  if (entries.length === 0) {
    return (
      <div className="rounded-xl border border-[#E6E8EC] bg-white p-12 text-center">
        <Monitor className="mx-auto h-8 w-8 text-[#5F6B7A]" />
        <p className="mt-3 font-display text-base font-semibold text-[#111827]">
          No digital displays provisioned
        </p>
        <p className="mt-1 text-sm text-[#5F6B7A]">
          Every registered restaurant automatically receives a dedicated screen link like
          /display/REST001.
        </p>
        <Link
          to="/admin/restaurants"
          className="mt-5 inline-flex h-10 items-center rounded-lg bg-[#D9531E] px-4 text-sm font-semibold text-white hover:bg-[#B84214]"
        >
          Add Restaurant
        </Link>
      </div>
    );
  }

  const liveScreens = entries.filter(
    (e) => e.restaurant.status === 'ACTIVE' && e.restaurant.subscriptionStatus === 'ACTIVE',
  ).length;
  const blockedScreens = entries.length - liveScreens;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs text-[#5F6B7A] tabular-nums">
          <span>{entries.length} Screens</span>
          <span aria-hidden="true">·</span>
          <span>{liveScreens} Available</span>
          <span aria-hidden="true">·</span>
          <span>{blockedScreens} Blocked</span>
        </div>

        <button
          type="button"
          onClick={loadDisplays}
          className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#E6E8EC] bg-white px-4 text-xs font-semibold text-[#111827] hover:bg-[#F5F6F8] transition-colors"
        >
          <RefreshCw className="h-3.5 w-3.5 text-[#5F6B7A]" />
          <span>Refresh Screens</span>
        </button>
      </div>

      <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
        {entries.map(({ restaurant, display }) => {
          const displayPath = `/display/${restaurant.restaurantId}`;
          const isAvailable =
            restaurant.status === 'ACTIVE' && restaurant.subscriptionStatus === 'ACTIVE';
          const menuPreviewUrl = display?.menu?.imageUrl || null;

          return (
            <article
              key={restaurant.restaurantId}
              className="flex flex-col rounded-xl border border-[#E6E8EC] bg-white overflow-hidden"
            >
              {/* 16:9 Screen Bezel Preview */}
              <div className="relative aspect-video bg-[#111827] border-b border-[#E6E8EC] flex items-center justify-center p-2">
                {isAvailable && menuPreviewUrl ? (
                  <img
                    src={menuPreviewUrl}
                    alt={`${restaurant.name} active display menu`}
                    referrerPolicy="no-referrer"
                    className="h-full w-full rounded object-contain"
                  />
                ) : (
                  <div className="px-6 text-center">
                    <Monitor className="mx-auto h-7 w-7 text-white/40" />
                    <p className="mt-2 text-xs font-medium text-white/75">
                      {!isAvailable
                        ? 'Screen paused (inactive plan or venue)'
                        : 'Screen online · awaiting menu board'}
                    </p>
                  </div>
                )}
              </div>

              <div className="flex flex-1 flex-col justify-between p-5">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold text-[#5F6B7A]">
                      {restaurant.restaurantId}
                    </span>
                    <span className="font-mono text-xs font-semibold text-[#111827] tabular-nums">
                      v{restaurant.currentMenuVersion}
                    </span>
                  </div>
                  <h3 className="mt-1 font-display text-base font-bold text-[#111827] truncate">
                    {restaurant.name}
                  </h3>

                  <div className="mt-3 flex items-center justify-between gap-2 text-xs border-t border-[#E6E8EC] pt-3">
                    <span className="text-[#5F6B7A]">Display Status</span>
                    <StatusText
                      status={isAvailable ? 'ACTIVE' : 'INACTIVE'}
                      activeLabel="Available"
                      inactiveLabel="Blocked"
                    />
                  </div>

                  <div className="mt-2.5 flex items-center justify-between gap-2 text-xs">
                    <span className="text-[#5F6B7A]">Subscription</span>
                    <StatusText
                      status={restaurant.subscriptionStatus}
                      activeLabel="Subscribed"
                      inactiveLabel="Paused"
                    />
                  </div>

                  <div className="mt-3 rounded-lg bg-[#F5F6F8] px-3 py-2 font-mono text-xs text-[#111827] truncate">
                    {displayPath}
                  </div>
                </div>

                <div className="mt-4 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleCopyUrl(restaurant.restaurantId)}
                    className="flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#E6E8EC] bg-white px-3 text-xs font-semibold text-[#111827] hover:bg-[#F5F6F8] whitespace-nowrap"
                  >
                    {copiedId === restaurant.restaurantId ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-[#15803D]" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5 text-[#5F6B7A]" />
                        <span>Copy URL</span>
                      </>
                    )}
                  </button>
                  <Link
                    to={`/admin/menus?restaurantId=${encodeURIComponent(restaurant.restaurantId)}`}
                    className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#E6E8EC] bg-white text-[#5F6B7A] hover:bg-[#F5F6F8] hover:text-[#111827]"
                    title="Manage menu board"
                    aria-label={`Manage menu board for ${restaurant.name}`}
                  >
                    <FileImage className="h-3.5 w-3.5" />
                  </Link>
                  <Link
                    to={`/admin/qr-codes?restaurantId=${encodeURIComponent(restaurant.restaurantId)}`}
                    className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#E6E8EC] bg-white text-[#5F6B7A] hover:bg-[#F5F6F8] hover:text-[#111827]"
                    title="QR code"
                    aria-label={`Open QR code for ${restaurant.name}`}
                  >
                    <QrCode className="h-3.5 w-3.5" />
                  </Link>
                  <a
                    href={displayPath}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex h-9 items-center justify-center gap-1.5 rounded-lg bg-[#D9531E] px-3.5 text-xs font-semibold text-white hover:bg-[#B84214] transition-colors whitespace-nowrap"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    <span>Launch</span>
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
