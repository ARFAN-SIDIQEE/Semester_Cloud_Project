import { ExternalLink, Store } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { DynamicMenuEditor } from '../components/DynamicMenuEditor';
import { StatusText } from '../components/StatusText';
import { apiClient, extractApiErrorMessage } from '../services/apiClient';
import type { ApiSuccessEnvelope, Restaurant } from '../types/api';

export function DynamicMenuPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [selectedId, setSelectedId] = useState<string>(
    searchParams.get('restaurantId')?.toUpperCase() || '',
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadRestaurants = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.get<ApiSuccessEnvelope<{ items: Restaurant[] }>>(
        '/restaurants',
        { params: { page: 1, limit: 100 } },
      );
      const list = res.data.data.items;
      setRestaurants(list);
      if (list.length > 0) {
        const paramId = searchParams.get('restaurantId')?.toUpperCase();
        const exists = paramId && list.some((r) => r.restaurantId === paramId);
        const nextId = exists ? paramId : list[0].restaurantId;
        setSelectedId((prev) =>
          prev && list.some((r) => r.restaurantId === prev) ? prev : nextId,
        );
      }
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Failed to load restaurants.'));
    } finally {
      setLoading(false);
    }
  }, [searchParams]);

  useEffect(() => {
    loadRestaurants();
  }, [loadRestaurants]);

  const handleSelectRestaurant = (rid: string) => {
    setSelectedId(rid);
    setSearchParams(rid ? { restaurantId: rid } : {}, { replace: true });
  };

  const selectedRestaurant = restaurants.find((r) => r.restaurantId === selectedId) || null;

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-16 rounded-xl border border-[#E6E8EC] bg-white animate-pulse" />
        <div className="h-64 rounded-xl border border-[#E6E8EC] bg-white animate-pulse" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 px-5 py-4 text-sm text-[#B91C1C]">
        {error}
      </div>
    );
  }

  if (restaurants.length === 0) {
    return (
      <div className="rounded-xl border border-[#E6E8EC] bg-white p-12 text-center">
        <Store className="mx-auto h-10 w-10 text-[#5F6B7A]" />
        <h2 className="mt-3 font-display text-lg font-bold text-[#111827]">
          No restaurants registered yet
        </h2>
        <p className="mx-auto mt-1 max-w-md text-sm text-[#5F6B7A]">
          Create your first restaurant to start building dynamic menu categories, dishes, pricing,
          and custom display backgrounds.
        </p>
        <Link
          to="/admin/restaurants"
          className="mt-5 inline-flex h-10 items-center rounded-lg bg-[#D9531E] px-5 text-sm font-semibold text-white hover:bg-[#B84214]"
        >
          Go to Restaurants
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Restaurant Selector Bar */}
      <div className="flex flex-col gap-3 rounded-xl border border-[#E6E8EC] bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-3 min-w-0">
          <label
            htmlFor="menu-builder-restaurant"
            className="text-xs font-semibold text-[#5F6B7A] whitespace-nowrap"
          >
            Editing Menu For
          </label>
          <select
            id="menu-builder-restaurant"
            value={selectedId}
            onChange={(e) => handleSelectRestaurant(e.target.value)}
            className="h-10 min-w-[240px] rounded-lg border border-[#E6E8EC] bg-[#F5F6F8] px-3 text-sm font-semibold text-[#111827] focus:border-[#D9531E] focus:bg-white focus:outline-none"
          >
            {restaurants.map((r) => (
              <option key={r.restaurantId} value={r.restaurantId}>
                {r.name} ({r.restaurantId})
              </option>
            ))}
          </select>

          {selectedRestaurant && (
            <StatusText
              status={selectedRestaurant.subscriptionStatus}
              activeLabel="Subscription Active"
              inactiveLabel="Subscription Expired"
            />
          )}
        </div>

        {selectedRestaurant && (
          <a
            href={`/display/${encodeURIComponent(selectedRestaurant.restaurantId)}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-[#E6E8EC] bg-white px-4 text-xs font-semibold text-[#111827] hover:bg-[#F5F6F8] whitespace-nowrap"
          >
            <ExternalLink className="h-3.5 w-3.5 text-[#D9531E]" />
            <span>Open Display ({selectedRestaurant.restaurantId})</span>
          </a>
        )}
      </div>

      {selectedId && (
        <DynamicMenuEditor
          key={selectedId}
          client={apiClient}
          mode="admin"
          restaurantId={selectedId}
          onDataChanged={loadRestaurants}
        />
      )}
    </div>
  );
}
