import { ArrowUpRight, MoreVertical, Plus, RefreshCw, Store } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { apiClient, extractApiErrorMessage } from '../services/apiClient';
import type {
  ApiSuccessEnvelope,
  DashboardOverview,
  Restaurant,
  SystemSettingsPayload,
} from '../types/api';
import { formatBytes, formatTimestamp } from '../validators/clientValidators';

type ChartMode = 'venue' | 'timeline';
type TableFilter = 'ALL' | 'UPLOAD' | 'REPLACE';
type OverviewScope = 'all' | 'active' | 'paused';

function getVenueInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return name.slice(0, 2).toUpperCase() || 'RS';
}

function getActorInitials(email: string): string {
  const local = email.split('@')[0] || 'AD';
  return local.slice(0, 2).toUpperCase();
}

export function OverviewPage() {
  const navigate = useNavigate();

  const [data, setData] = useState<DashboardOverview | null>(null);
  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [pollingMs, setPollingMs] = useState<number>(5000);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [chartMode, setChartMode] = useState<ChartMode>('venue');
  const [tableFilter, setTableFilter] = useState<TableFilter>('ALL');
  const [scopeFilter, setScopeFilter] = useState<OverviewScope>('all');

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [overviewRes, restRes, settingsRes] = await Promise.all([
        apiClient.get<ApiSuccessEnvelope<DashboardOverview>>('/dashboard/overview'),
        apiClient.get<ApiSuccessEnvelope<{ items: Restaurant[]; total: number }>>('/restaurants', {
          params: { limit: 20 },
        }),
        apiClient.get<ApiSuccessEnvelope<SystemSettingsPayload>>('/settings').catch(() => null),
      ]);

      setData(overviewRes.data.data);
      setRestaurants(restRes.data.data.items);
      if (settingsRes?.data?.data?.settings?.pollingIntervalMs) {
        setPollingMs(settingsRes.data.data.settings.pollingIntervalMs);
      }
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Failed to load dashboard overview.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  const filteredUpdates = useMemo(() => {
    if (!data) return [];
    if (tableFilter === 'ALL') return data.recentMenuUpdates;
    return data.recentMenuUpdates.filter((item) => item.action === tableFilter);
  }, [data, tableFilter]);

  const venueChartBars = useMemo(() => {
    const sorted = [...restaurants]
      .sort((a, b) => b.currentMenuVersion - a.currentMenuVersion)
      .slice(0, 8);
    const maxVal = Math.max(1, ...sorted.map((r) => r.currentMenuVersion));
    return sorted.map((r) => ({
      key: r.restaurantId,
      label: r.restaurantId,
      tooltip: `${r.name} · v${r.currentMenuVersion}`,
      value: r.currentMenuVersion,
      heightPct: r.currentMenuVersion > 0 ? Math.max(22, Math.round((r.currentMenuVersion / maxVal) * 100)) : 12,
      isPeak: r.currentMenuVersion > 0 && r.currentMenuVersion === maxVal,
    }));
  }, [restaurants]);

  const timelineChartBars = useMemo(() => {
    const days: { key: string; label: string; count: number }[] = [];
    const now = new Date();
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(now.getDate() - i);
      const key = d.toISOString().slice(0, 10);
      const label = d.toLocaleDateString(undefined, { weekday: 'short' });
      days.push({ key, label, count: 0 });
    }
    if (data) {
      for (const item of data.recentMenuUpdates) {
        const dayKey = new Date(item.uploadedAt).toISOString().slice(0, 10);
        const match = days.find((d) => d.key === dayKey);
        if (match) match.count += 1;
      }
    }
    const maxCount = Math.max(1, ...days.map((d) => d.count));
    return days.map((d) => ({
      key: d.key,
      label: d.label,
      tooltip: `${d.label}: ${d.count} upload${d.count === 1 ? '' : 's'}`,
      value: d.count,
      heightPct: d.count > 0 ? Math.max(24, Math.round((d.count / maxCount) * 100)) : 12,
      isPeak: d.count > 0 && d.count === maxCount,
    }));
  }, [data]);

  const activeBars = chartMode === 'venue' ? venueChartBars : timelineChartBars;

  if (loading) {
    return (
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <div className="xl:col-span-8 space-y-5">
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <div
                key={i}
                className="h-32 rounded-2xl border border-[#EFEFEF] bg-white p-5 animate-pulse"
              />
            ))}
          </div>
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            <div className="lg:col-span-7 h-72 rounded-2xl border border-[#EFEFEF] bg-white animate-pulse" />
            <div className="lg:col-span-5 h-72 rounded-2xl border border-[#EFEFEF] bg-white animate-pulse" />
          </div>
          <div className="h-64 rounded-2xl border border-[#EFEFEF] bg-white animate-pulse" />
        </div>
        <div className="xl:col-span-4 space-y-5">
          <div className="h-80 rounded-2xl border border-[#EFEFEF] bg-white animate-pulse" />
          <div className="h-80 rounded-2xl border border-[#EFEFEF] bg-white animate-pulse" />
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="rounded-2xl border border-[#FCE8E6] bg-white p-8 text-center shadow-[0_2px_10px_rgba(17,24,39,0.03)]">
        <p className="text-sm font-semibold text-[#D93025]">{error || 'Unable to load overview'}</p>
        <button
          type="button"
          onClick={loadOverview}
          className="mt-4 inline-flex items-center gap-2 rounded-xl bg-[#E56B4E] px-4 py-2 text-sm font-semibold text-white hover:bg-[#D45B3E] transition-colors"
        >
          <RefreshCw className="h-4 w-4" />
          <span>Retry</span>
        </button>
      </div>
    );
  }

  const totalRestaurants = data.stats.totalRestaurants;
  const activeRestaurants = data.stats.activeRestaurants;
  const activeSubscriptions = data.stats.activeSubscriptions;
  const pausedSubscriptions = Math.max(0, totalRestaurants - activeSubscriptions);

  const activeVenuePct =
    totalRestaurants > 0 ? Math.round((activeRestaurants / totalRestaurants) * 100) : 0;
  const activeSubPct =
    totalRestaurants > 0 ? Math.round((activeSubscriptions / totalRestaurants) * 100) : 0;
  const venuesWithMenu = restaurants.filter((r) => r.currentMenuVersion > 0).length;

  // Semi-circular horseshoe gauge calculation (240deg arc)
  const radius = 74;
  const circumference = 2 * Math.PI * radius;
  const arcFraction = 240 / 360;
  const maxArcLength = circumference * arcFraction;
  const gaugePct =
    scopeFilter === 'paused'
      ? totalRestaurants > 0
        ? Math.round((pausedSubscriptions / totalRestaurants) * 100)
        : 0
      : activeSubPct;
  const activeArcLength = (Math.max(0, Math.min(100, gaugePct)) / 100) * maxArcLength;

  const rankedVenues = [...restaurants]
    .sort((a, b) => b.currentMenuVersion - a.currentMenuVersion)
    .slice(0, 4);
  const topVenueVersion = Math.max(1, ...rankedVenues.map((v) => v.currentMenuVersion));

  return (
    <div className="space-y-5">
      {/* Compact Subheader Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs font-medium text-[#6F767E]">
          Live inventory across {totalRestaurants} {totalRestaurants === 1 ? 'venue' : 'venues'},
          versioned cloud menus, and active display subscriptions.
        </p>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={loadOverview}
            className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[#EFEFEF] bg-white px-4 text-xs font-medium text-[#1A1D1F] hover:bg-[#F8F9FA] transition-colors whitespace-nowrap shrink-0"
          >
            <RefreshCw className="h-3.5 w-3.5 text-[#6F767E]" />
            <span>Refresh</span>
          </button>
          <Link
            to="/admin/restaurants"
            className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#E56B4E] px-4 text-xs font-semibold text-white hover:bg-[#D45B3E] transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Add Restaurant</span>
          </Link>
        </div>
      </div>

      {/* 3-Column Bento Grid */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        {/* Center Column (8 cols) */}
        <div className="xl:col-span-8 space-y-5">
          {/* Top KPI Row */}
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-3">
            {/* KPI 1: Active Restaurants */}
            <div className="rounded-2xl border border-[#EFEFEF] bg-white p-5 shadow-[0_4px_20px_rgba(0,0,0,0.03)]">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[13px] font-medium text-[#6F767E]">Active Restaurants</p>
                <Link
                  to="/admin/restaurants"
                  className="rounded-lg p-1 text-[#6F767E] hover:bg-[#F8F9FA] hover:text-[#1A1D1F]"
                  aria-label="Open restaurants management"
                  title="Manage restaurants"
                >
                  <MoreVertical className="h-4 w-4" />
                </Link>
              </div>
              <div className="mt-4 flex items-baseline justify-between gap-3">
                <p className="font-display text-[28px] leading-none font-bold tracking-tight text-[#1A1D1F] tabular-nums">
                  {activeRestaurants}
                </p>
                <span
                  className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold tabular-nums whitespace-nowrap ${
                    activeRestaurants > 0
                      ? 'bg-[#E6F4EA] text-[#1E8E3E]'
                      : 'bg-[#F8F9FA] text-[#6F767E]'
                  }`}
                >
                  {activeVenuePct}% Live
                </span>
              </div>
            </div>

            {/* KPI 2: Total Menu Uploads */}
            <div className="rounded-2xl border border-[#EFEFEF] bg-white p-5 shadow-[0_4px_20px_rgba(0,0,0,0.03)]">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[13px] font-medium text-[#6F767E]">Total Menu Uploads</p>
                <Link
                  to="/admin/menus"
                  className="rounded-lg p-1 text-[#6F767E] hover:bg-[#F8F9FA] hover:text-[#1A1D1F]"
                  aria-label="Open menu management"
                  title="Manage menus"
                >
                  <MoreVertical className="h-4 w-4" />
                </Link>
              </div>
              <div className="mt-4 flex items-baseline justify-between gap-3">
                <p className="font-display text-[28px] leading-none font-bold tracking-tight text-[#1A1D1F] tabular-nums">
                  {data.stats.totalMenuUploads}
                </p>
                <span
                  className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold tabular-nums whitespace-nowrap ${
                    data.recentMenuUpdates.length > 0
                      ? 'bg-[#E6F4EA] text-[#1E8E3E]'
                      : 'bg-[#F8F9FA] text-[#6F767E]'
                  }`}
                >
                  +{data.recentMenuUpdates.length} Recent
                </span>
              </div>
            </div>

            {/* KPI 3: Active Subscriptions */}
            <div className="rounded-2xl border border-[#EFEFEF] bg-white p-5 shadow-[0_4px_20px_rgba(0,0,0,0.03)]">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[13px] font-medium text-[#6F767E]">Active Subscriptions</p>
                <Link
                  to="/admin/subscriptions"
                  className="rounded-lg p-1 text-[#6F767E] hover:bg-[#F8F9FA] hover:text-[#1A1D1F]"
                  aria-label="Open subscriptions"
                  title="Manage subscriptions"
                >
                  <MoreVertical className="h-4 w-4" />
                </Link>
              </div>
              <div className="mt-4 flex items-baseline justify-between gap-3">
                <p className="font-display text-[28px] leading-none font-bold tracking-tight text-[#1A1D1F] tabular-nums">
                  {activeSubscriptions}
                </p>
                <span
                  className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold tabular-nums whitespace-nowrap ${
                    pausedSubscriptions > 0
                      ? 'bg-[#FCE8E6] text-[#D93025]'
                      : activeSubscriptions > 0
                        ? 'bg-[#E6F4EA] text-[#1E8E3E]'
                        : 'bg-[#F8F9FA] text-[#6F767E]'
                  }`}
                >
                  {pausedSubscriptions > 0
                    ? `${pausedSubscriptions} Paused`
                    : `${activeSubPct}% Active`}
                </span>
              </div>
            </div>
          </div>

          {/* Middle Row: Bar Chart + Ranked Venues */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* Menu Publishing Activity Chart */}
            <section className="lg:col-span-7 rounded-2xl border border-[#EFEFEF] bg-white p-5 shadow-[0_4px_20px_rgba(0,0,0,0.03)] flex flex-col justify-between">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="font-display text-sm font-bold text-[#1A1D1F]">
                    Menu Publishing Activity
                  </h2>
                  <p className="mt-2 font-display text-2xl font-bold text-[#1A1D1F] tabular-nums">
                    {data.stats.totalMenuUploads}{' '}
                    <span className="text-xs font-medium text-[#6F767E]">
                      total published versions
                    </span>
                  </p>
                  <p className="mt-0.5 text-[11px] text-[#1E8E3E] font-medium">
                    {venuesWithMenu} of {totalRestaurants} venues currently serving live menus
                  </p>
                </div>

                <div className="inline-flex h-10 items-center rounded-full bg-[#F8F9FA] p-1 border border-[#EFEFEF]">
                  <button
                    type="button"
                    onClick={() => setChartMode('venue')}
                    className={`h-8 rounded-full px-3.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                      chartMode === 'venue'
                        ? 'bg-[#E56B4E] text-white'
                        : 'text-[#6F767E] hover:text-[#1A1D1F]'
                    }`}
                  >
                    By Venue
                  </button>
                  <button
                    type="button"
                    onClick={() => setChartMode('timeline')}
                    className={`h-8 rounded-full px-3.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                      chartMode === 'timeline'
                        ? 'bg-[#E56B4E] text-white'
                        : 'text-[#6F767E] hover:text-[#1A1D1F]'
                    }`}
                  >
                    7 Days
                  </button>
                </div>
              </div>

              {activeBars.length === 0 ? (
                <div className="mt-6 flex h-44 flex-col items-center justify-center rounded-xl border border-dashed border-[#EFEFEF] bg-[#F8F9FA]/60 text-center px-4">
                  <p className="text-xs font-semibold text-[#1A1D1F]">No restaurant data yet</p>
                  <p className="mt-1 text-[11px] text-[#6F767E]">
                    Register your first venue to visualize menu versions across restaurants.
                  </p>
                </div>
              ) : (
                <div className="mt-6 relative">
                  {/* Horizontal Gridlines */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 top-4 bottom-6 flex flex-col justify-between"
                  >
                    <div className="border-b border-dashed border-[#EFEFEF]" />
                    <div className="border-b border-dashed border-[#EFEFEF]" />
                    <div className="border-b border-dashed border-[#EFEFEF]" />
                  </div>

                  <div className="relative flex h-44 items-end justify-around gap-3 pt-6 px-1">
                    {activeBars.map((bar) => (
                      <button
                        key={bar.key}
                        type="button"
                        onClick={() => {
                          if (chartMode === 'venue') {
                            navigate(`/admin/menus?restaurantId=${bar.key}`);
                          }
                        }}
                        title={bar.tooltip}
                        className="group flex h-full flex-1 max-w-[44px] flex-col items-center justify-end focus:outline-none"
                      >
                        <span
                          className={`mb-1.5 font-mono text-[11px] font-semibold tabular-nums transition-opacity ${
                            bar.isPeak
                              ? 'text-[#1A1D1F] opacity-100'
                              : 'text-[#6F767E] opacity-0 group-hover:opacity-100'
                          }`}
                        >
                          {chartMode === 'venue' ? `v${bar.value}` : bar.value}
                        </span>
                        <div className="w-full flex-1 flex items-end">
                          <div
                            style={{ height: `${bar.heightPct}%` }}
                            className={`w-full rounded-t-xl transition-all duration-200 ${
                              bar.isPeak
                                ? 'bg-[#E56B4E] shadow-[0_4px_12px_rgba(229,107,78,0.28)]'
                                : 'bg-[#F4C3B6] group-hover:bg-[#E56B4E]/80'
                            }`}
                          />
                        </div>
                        <span
                          className={`mt-2 font-mono text-[11px] truncate max-w-full ${
                            bar.isPeak ? 'font-bold text-[#1A1D1F]' : 'text-[#6F767E]'
                          }`}
                        >
                          {bar.label}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </section>

            {/* Top Registered Venues List */}
            <section className="lg:col-span-5 rounded-2xl border border-[#EFEFEF] bg-white p-5 shadow-[0_2px_10px_rgba(17,24,39,0.03)] flex flex-col">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-sm font-bold text-[#1A1D1F]">Top Venues</h2>
                <Link
                  to="/admin/restaurants"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#E56B4E] hover:underline"
                >
                  <span>View all</span>
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </Link>
              </div>

              {rankedVenues.length === 0 ? (
                <div className="mt-5 flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-[#EFEFEF] bg-[#F8F9FA]/60 p-6 text-center">
                  <Store className="h-6 w-6 text-[#6F767E]" />
                  <p className="mt-2 text-xs font-semibold text-[#1A1D1F]">No venues registered</p>
                  <Link
                    to="/admin/restaurants"
                    className="mt-3 rounded-xl bg-[#E56B4E] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#D45B3E]"
                  >
                    Create REST001
                  </Link>
                </div>
              ) : (
                <ul className="mt-4 space-y-2.5 flex-1">
                  {rankedVenues.map((venue, idx) => {
                    const sharePct =
                      venue.currentMenuVersion > 0
                        ? Math.round((venue.currentMenuVersion / topVenueVersion) * 100)
                        : 0;
                    return (
                      <li key={venue.restaurantId}>
                        <Link
                          to={`/admin/menus?restaurantId=${venue.restaurantId}`}
                          className="flex items-center gap-3 rounded-xl border border-[#EFEFEF] bg-[#F8F9FA]/50 px-3.5 py-2.5 hover:border-[#E56B4E]/35 hover:bg-[#FDF1EE]/50 transition-colors"
                        >
                          <div
                            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full font-display text-xs font-bold ${
                              idx === 0
                                ? 'bg-[#E56B4E] text-white'
                                : 'bg-[#FDF1EE] text-[#E56B4E]'
                            }`}
                          >
                            {getVenueInitials(venue.name)}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-xs font-bold text-[#1A1D1F]">{venue.name}</p>
                            <div className="mt-0.5 flex items-center gap-2 text-[11px] text-[#6F767E] tabular-nums">
                              <span className="font-mono">{venue.restaurantId}</span>
                              <span aria-hidden="true">·</span>
                              <span>
                                {venue.currentMenuVersion > 0
                                  ? `Menu v${venue.currentMenuVersion}`
                                  : 'Awaiting menu'}
                              </span>
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <span className="font-mono text-xs font-bold text-[#1A1D1F] tabular-nums">
                              {sharePct}%
                            </span>
                            <p
                              className={`text-[10px] font-semibold ${
                                venue.subscriptionStatus === 'ACTIVE'
                                  ? 'text-[#1E8E3E]'
                                  : 'text-[#D93025]'
                              }`}
                            >
                              {venue.subscriptionStatus === 'ACTIVE' ? 'Live' : 'Paused'}
                            </p>
                          </div>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </div>

          {/* Bottom Table Card: Recent Menu Updates */}
          <section className="rounded-2xl border border-[#EFEFEF] bg-white shadow-[0_4px_20px_rgba(0,0,0,0.03)] overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-[#EFEFEF]">
              <h2 className="font-display text-sm font-bold text-[#1A1D1F]">
                Recent Menu Updates
              </h2>

              <div className="inline-flex h-10 items-center rounded-full bg-[#F8F9FA] p-1 border border-[#EFEFEF]">
                {(['ALL', 'UPLOAD', 'REPLACE'] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setTableFilter(tab)}
                    className={`h-8 rounded-full px-3.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                      tableFilter === tab
                        ? 'bg-[#E56B4E] text-white'
                        : 'text-[#6F767E] hover:text-[#1A1D1F]'
                    }`}
                  >
                    {tab === 'ALL' ? 'All' : tab === 'UPLOAD' ? 'Uploaded' : 'Replaced'}
                  </button>
                ))}
              </div>
            </div>

            {filteredUpdates.length === 0 ? (
              <div className="p-8 text-center">
                <p className="text-sm font-semibold text-[#1A1D1F]">
                  No menu updates match this filter
                </p>
                <p className="mt-1 text-xs text-[#6F767E]">
                  Upload a PNG or JPEG menu image to publish it to a restaurant display.
                </p>
                <Link
                  to="/admin/menus"
                  className="mt-4 inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#E56B4E] px-4 text-xs font-semibold text-white hover:bg-[#D45B3E]"
                >
                  Open Menu Upload
                </Link>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-[#EFEFEF] bg-[#F8F9FA]/70 text-[11px] font-semibold uppercase tracking-wide text-[#6F767E]">
                      <th className="px-5 py-3">Restaurant ID</th>
                      <th className="px-4 py-3">Menu File</th>
                      <th className="px-4 py-3">Time</th>
                      <th className="px-4 py-3">Version</th>
                      <th className="px-5 py-3 text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EFEFEF]">
                    {filteredUpdates.map((item) => {
                      const isReplace = item.action === 'REPLACE';
                      return (
                        <tr key={item.id} className="h-[52px] hover:bg-[#F8F9FA]/80 transition-colors">
                          <td className="px-5 py-2.5 font-mono text-xs font-semibold text-[#1A1D1F]">
                            <Link
                              to={`/admin/menus?restaurantId=${item.restaurantId}`}
                              className="hover:text-[#E56B4E]"
                            >
                              {item.restaurantId}
                            </Link>
                          </td>
                          <td className="px-4 py-2.5">
                            <div className="max-w-[190px] truncate text-xs font-semibold text-[#1A1D1F]">
                              {item.fileName}
                            </div>
                            <div className="text-[11px] text-[#6F767E] font-mono tabular-nums">
                              {formatBytes(item.fileSize)} · {item.storageProvider}
                            </div>
                          </td>
                          <td className="px-4 py-2.5 font-mono text-xs text-[#6F767E] tabular-nums whitespace-nowrap">
                            {formatTimestamp(item.uploadedAt)}
                          </td>
                          <td className="px-4 py-2.5 font-mono text-xs font-bold text-[#1A1D1F] tabular-nums">
                            v{item.version}
                          </td>
                          <td className="px-5 py-2.5 text-right">
                            <span
                              className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold whitespace-nowrap ${
                                isReplace
                                  ? 'bg-[#FEF3C7] text-[#B45309]'
                                  : 'bg-[#E6F4EA] text-[#1E8E3E]'
                              }`}
                            >
                              {isReplace ? 'Replaced' : 'Completed'}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>

        {/* Right Summary Panel (4 cols) */}
        <div className="xl:col-span-4 space-y-5">
          {/* Display & Subscription Overview Card */}
          <section className="rounded-2xl border border-[#EFEFEF] bg-white p-5 shadow-[0_2px_10px_rgba(17,24,39,0.03)]">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-sm font-bold text-[#1A1D1F]">Display Overview</h2>
              <select
                aria-label="Filter display overview scope"
                value={scopeFilter}
                onChange={(e) => setScopeFilter(e.target.value as OverviewScope)}
                className="rounded-xl border border-[#EFEFEF] bg-[#F8F9FA] px-2.5 py-1 text-xs font-medium text-[#1A1D1F] focus:border-[#E56B4E] focus:outline-none"
              >
                <option value="all">All Plans</option>
                <option value="active">Active</option>
                <option value="paused">Paused</option>
              </select>
            </div>

            {/* 3 Mini Metrics */}
            <div className="mt-5 grid grid-cols-3 gap-2 text-center">
              <div className="rounded-xl bg-[#F8F9FA] px-2 py-2.5">
                <p className="text-[11px] text-[#6F767E]">Total Venues</p>
                <p className="mt-1 font-display text-sm font-bold text-[#1A1D1F] tabular-nums">
                  {totalRestaurants}
                </p>
              </div>
              <div className="rounded-xl bg-[#F8F9FA] px-2 py-2.5">
                <p className="text-[11px] text-[#6F767E]">Live Menus</p>
                <p className="mt-1 font-display text-sm font-bold text-[#1A1D1F] tabular-nums">
                  {venuesWithMenu}
                </p>
              </div>
              <div className="rounded-xl bg-[#F8F9FA] px-2 py-2.5">
                <p className="text-[11px] text-[#6F767E]">Poll Rate</p>
                <p className="mt-1 font-display text-sm font-bold text-[#1A1D1F] tabular-nums">
                  {Math.round(pollingMs / 1000)}s
                </p>
              </div>
            </div>

            {/* Semi-Circular Horseshoe Donut Gauge */}
            <div className="mt-4 flex flex-col items-center">
              <div className="relative h-44 w-48">
                <svg viewBox="0 0 200 180" className="h-full w-full" aria-hidden="true">
                  <g transform="rotate(150 100 100)">
                    <circle
                      cx="100"
                      cy="100"
                      r={radius}
                      fill="none"
                      stroke="#F4C3B6"
                      strokeOpacity="0.45"
                      strokeWidth="16"
                      strokeLinecap="round"
                      strokeDasharray={`${maxArcLength} ${circumference}`}
                    />
                    <circle
                      cx="100"
                      cy="100"
                      r={radius}
                      fill="none"
                      stroke="#E56B4E"
                      strokeWidth="16"
                      strokeLinecap="round"
                      strokeDasharray={`${activeArcLength} ${circumference}`}
                    />
                  </g>
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center pt-2">
                  <span className="font-display text-2xl font-bold text-[#1A1D1F] tabular-nums">
                    {gaugePct}%
                  </span>
                  <span className="mt-0.5 text-[11px] font-medium text-[#6F767E]">
                    {scopeFilter === 'paused' ? 'Paused Share' : 'Active Coverage'}
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-center gap-6 text-xs text-[#6F767E]">
                <div className="flex items-center gap-2">
                  <span className="h-2 w-2 rounded-full bg-[#E56B4E]" aria-hidden="true" />
                  <span className="tabular-nums">Active {activeSubscriptions}</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="h-2 w-2 rounded-full bg-[#F4C3B6]" aria-hidden="true" />
                  <span className="tabular-nums">Paused {pausedSubscriptions}</span>
                </div>
              </div>

              <Link
                to="/admin/displays"
                className="mt-5 flex h-10 w-full items-center justify-center rounded-xl border border-[#E56B4E]/40 bg-white px-4 text-xs font-semibold text-[#E56B4E] hover:bg-[#FDF1EE] transition-colors"
              >
                View Digital Displays
              </Link>
            </div>
          </section>

          {/* Recent Activity Feed Card */}
          <section className="rounded-2xl border border-[#EFEFEF] bg-white p-5 shadow-[0_2px_10px_rgba(17,24,39,0.03)]">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-sm font-bold text-[#1A1D1F]">Recent Activity</h2>
              <Link
                to="/admin/settings"
                className="text-xs font-semibold text-[#6F767E] hover:text-[#E56B4E]"
              >
                Audit Log
              </Link>
            </div>

            {data.recentActivities.length === 0 ? (
              <div className="mt-4 rounded-xl border border-dashed border-[#EFEFEF] bg-[#F8F9FA]/60 p-6 text-center">
                <p className="text-xs font-semibold text-[#1A1D1F]">No recent activity</p>
                <p className="mt-1 text-[11px] text-[#6F767E]">
                  Restaurant changes, subscription updates, and menu uploads appear here.
                </p>
              </div>
            ) : (
              <ul className="mt-4 space-y-3">
                {data.recentActivities.slice(0, 5).map((act) => (
                  <li
                    key={act.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-[#EFEFEF] bg-[#F8F9FA]/50 px-3.5 py-2.5"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#FDF1EE] font-display text-[11px] font-bold text-[#E56B4E]">
                        {getActorInitials(act.actorEmail)}
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-[#1A1D1F]">
                          {act.description}
                        </p>
                        <p className="mt-0.5 truncate font-mono text-[11px] text-[#6F767E] tabular-nums">
                          {act.entityId} · {formatTimestamp(act.createdAt)}
                        </p>
                      </div>
                    </div>
                    <span className="shrink-0 font-mono text-[11px] font-semibold text-[#6F767E]">
                      {act.entityType.slice(0, 4)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
