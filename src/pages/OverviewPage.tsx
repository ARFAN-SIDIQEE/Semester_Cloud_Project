import {
  ArrowUpRight,
  CalendarClock,
  CheckCircle2,
  CreditCard,
  FileImage,
  Monitor,
  Plus,
  QrCode,
  RefreshCw,
  ShieldAlert,
  Store,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { StatusText } from '../components/StatusText';
import { apiClient, extractApiErrorMessage } from '../services/apiClient';
import type { ApiSuccessEnvelope, DashboardOverview, Restaurant } from '../types/api';
import { formatBytes, formatTimestamp } from '../validators/clientValidators';

type ChartMode = 'venue' | 'timeline';
type TableFilter = 'ALL' | 'UPLOAD' | 'REPLACE';

function getVenueInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return name.slice(0, 2).toUpperCase() || 'MC';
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

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const overviewRes =
        await apiClient.get<ApiSuccessEnvelope<DashboardOverview>>('/dashboard/overview');
      const payload = overviewRes.data.data;
      setData(payload);
      setRestaurants(payload.restaurants || []);
      if (payload.pollingIntervalMs) {
        setPollingMs(payload.pollingIntervalMs);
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

  const venueChartData = useMemo(() => {
    const sorted = [...restaurants]
      .sort((a, b) => b.currentMenuVersion - a.currentMenuVersion)
      .slice(0, 8);
    const maxVal = Math.max(0, ...sorted.map((r) => r.currentMenuVersion));
    return sorted.map((r) => ({
      name: r.restaurantId,
      fullName: r.name,
      value: r.currentMenuVersion,
      isPeak: maxVal > 0 && r.currentMenuVersion === maxVal,
    }));
  }, [restaurants]);

  const timelineChartData = useMemo(() => {
    const days: { key: string; name: string; fullName: string; value: number }[] = [];
    const now = new Date();
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(now.getDate() - i);
      const key = d.toISOString().slice(0, 10);
      const name = d.toLocaleDateString(undefined, { weekday: 'short' });
      const fullName = d.toLocaleDateString(undefined, {
        month: 'short',
        day: 'numeric',
      });
      days.push({ key, name, fullName, value: 0 });
    }
    if (data) {
      for (const item of data.recentMenuUpdates) {
        const dayKey = new Date(item.uploadedAt).toISOString().slice(0, 10);
        const match = days.find((d) => d.key === dayKey);
        if (match) match.value += 1;
      }
    }
    const maxVal = Math.max(0, ...days.map((d) => d.value));
    return days.map((d) => ({
      ...d,
      isPeak: maxVal > 0 && d.value === maxVal,
    }));
  }, [data]);

  const activeChartData = chartMode === 'venue' ? venueChartData : timelineChartData;

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-28 rounded-xl border border-[#E6E8EC] bg-white animate-pulse" />
          ))}
        </div>
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
          <div className="xl:col-span-8 h-80 rounded-xl border border-[#E6E8EC] bg-white animate-pulse" />
          <div className="xl:col-span-4 h-80 rounded-xl border border-[#E6E8EC] bg-white animate-pulse" />
        </div>
        <div className="h-72 rounded-xl border border-[#E6E8EC] bg-white animate-pulse" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="rounded-xl border border-red-200 bg-white p-8 text-center">
        <p className="text-sm font-semibold text-[#B91C1C]">{error || 'Unable to load overview'}</p>
        <button
          type="button"
          onClick={loadOverview}
          className="mt-4 inline-flex h-10 items-center gap-2 rounded-lg bg-[#D9531E] px-4 text-sm font-semibold text-white hover:bg-[#B84214] transition-colors"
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
  const venuesWithMenu = restaurants.filter((r) => r.currentMenuVersion > 0).length;
  const liveDisplays = restaurants.filter(
    (r) =>
      r.status === 'ACTIVE' &&
      r.subscriptionStatus === 'ACTIVE' &&
      r.currentMenuVersion > 0,
  ).length;

  const activeVenuePct =
    totalRestaurants > 0 ? Math.round((activeRestaurants / totalRestaurants) * 100) : 0;
  const activeSubPct =
    totalRestaurants > 0 ? Math.round((activeSubscriptions / totalRestaurants) * 100) : 0;

  const pieData =
    totalRestaurants > 0
      ? [
          { name: 'Active Plans', value: activeSubscriptions, color: '#D9531E' },
          { name: 'Paused Plans', value: pausedSubscriptions, color: '#E2E8F0' },
        ]
      : [{ name: 'No Venues', value: 1, color: '#E2E8F0' }];

  const rankedVenues = [...restaurants]
    .sort((a, b) => b.currentMenuVersion - a.currentMenuVersion)
    .slice(0, 5);

  const subSummary = data.subscriptionSummary;

  return (
    <div className="space-y-6">
      {/* Subscription Expired Alert Banner (Required Admin Copy) */}
      {subSummary && subSummary.expiredSubscriptions > 0 && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-5 py-3.5"
        >
          <div className="flex items-center gap-3 text-sm text-[#B91C1C]">
            <ShieldAlert className="h-5 w-5 shrink-0" />
            <span>
              <strong>Subscription Expired:</strong> {subSummary.expiredSubscriptions} restaurant
              {subSummary.expiredSubscriptions === 1 ? ' has' : 's have'} an expired subscription.
              Their customer digital displays are currently disabled until renewed.
            </span>
          </div>
          <Link
            to="/admin/subscriptions?status=EXPIRED"
            className="inline-flex h-9 items-center rounded-lg bg-[#B91C1C] px-3.5 text-xs font-semibold text-white hover:bg-red-800 whitespace-nowrap"
          >
            Renew Expired Plans
          </Link>
        </div>
      )}

      {/* Action Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs text-[#5F6B7A] tabular-nums">
          <span>{totalRestaurants} Locations</span>
          <span aria-hidden="true">·</span>
          <span>{venuesWithMenu} Live Boards</span>
          <span aria-hidden="true">·</span>
          <span>Poll Interval {Math.round(pollingMs / 1000)}s</span>
          {subSummary && subSummary.pendingPayments > 0 && (
            <>
              <span aria-hidden="true">·</span>
              <Link
                to="/admin/subscriptions"
                className="font-semibold text-[#B45309] hover:underline"
              >
                {subSummary.pendingPayments} Pending Payment
                {subSummary.pendingPayments === 1 ? '' : 's'}
              </Link>
            </>
          )}
          {subSummary && subSummary.expiringSoon > 0 && (
            <>
              <span aria-hidden="true">·</span>
              <Link
                to="/admin/subscriptions"
                className="inline-flex items-center gap-1 font-semibold text-[#D9531E] hover:underline"
              >
                <CalendarClock className="h-3.5 w-3.5" />
                <span>{subSummary.expiringSoon} Expiring ≤ 7d</span>
              </Link>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={loadOverview}
            className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#E6E8EC] bg-white px-4 text-sm font-medium text-[#111827] hover:bg-[#F5F6F8] transition-colors whitespace-nowrap shrink-0"
          >
            <RefreshCw className="h-4 w-4 text-[#5F6B7A]" />
            <span>Refresh</span>
          </button>
          <Link
            to="/admin/qr-codes"
            className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#E6E8EC] bg-white px-4 text-sm font-medium text-[#111827] hover:bg-[#F5F6F8] transition-colors whitespace-nowrap shrink-0"
          >
            <QrCode className="h-4 w-4 text-[#5F6B7A]" />
            <span>QR Codes</span>
          </Link>
          <Link
            to="/admin/restaurants"
            className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#D9531E] px-4 text-sm font-semibold text-white hover:bg-[#B84214] transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" />
            <span>Add Restaurant</span>
          </Link>
        </div>
      </div>

      {/* 4-Column KPI Row (100% Real Data) */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Link
          to="/admin/restaurants"
          className="group rounded-xl border border-[#E6E8EC] bg-white p-5 hover:border-[#D9531E]/50 transition-colors"
        >
          <div className="flex items-center justify-between text-[#5F6B7A]">
            <span className="text-xs font-medium">Active Restaurants</span>
            <Store className="h-4 w-4 group-hover:text-[#D9531E] transition-colors" />
          </div>
          <p className="mt-3 font-display text-3xl font-bold tracking-tight text-[#111827] tabular-nums">
            {activeRestaurants}
          </p>
          <p className="mt-1.5 text-xs text-[#5F6B7A] tabular-nums">
            {activeVenuePct}% of {totalRestaurants} total
          </p>
        </Link>

        <Link
          to="/admin/menus"
          className="group rounded-xl border border-[#E6E8EC] bg-white p-5 hover:border-[#D9531E]/50 transition-colors"
        >
          <div className="flex items-center justify-between text-[#5F6B7A]">
            <span className="text-xs font-medium">Published Menu Boards</span>
            <FileImage className="h-4 w-4 group-hover:text-[#D9531E] transition-colors" />
          </div>
          <p className="mt-3 font-display text-3xl font-bold tracking-tight text-[#111827] tabular-nums">
            {data.stats.totalMenuUploads}
          </p>
          <p className="mt-1.5 text-xs text-[#5F6B7A] tabular-nums">
            {venuesWithMenu} venues with live image
          </p>
        </Link>

        <Link
          to="/admin/displays"
          className="group rounded-xl border border-[#E6E8EC] bg-white p-5 hover:border-[#D9531E]/50 transition-colors"
        >
          <div className="flex items-center justify-between text-[#5F6B7A]">
            <span className="text-xs font-medium">Live Displays</span>
            <Monitor className="h-4 w-4 group-hover:text-[#D9531E] transition-colors" />
          </div>
          <p className="mt-3 font-display text-3xl font-bold tracking-tight text-[#111827] tabular-nums">
            {liveDisplays}
          </p>
          <p className="mt-1.5 text-xs text-[#5F6B7A] tabular-nums">
            Ready to broadcast across venues
          </p>
        </Link>

        <Link
          to="/admin/subscriptions"
          className="group rounded-xl border border-[#E6E8EC] bg-white p-5 hover:border-[#D9531E]/50 transition-colors"
        >
          <div className="flex items-center justify-between text-[#5F6B7A]">
            <span className="text-xs font-medium">Active Subscriptions</span>
            <CreditCard className="h-4 w-4 group-hover:text-[#D9531E] transition-colors" />
          </div>
          <p className="mt-3 font-display text-3xl font-bold tracking-tight text-[#111827] tabular-nums">
            {activeSubscriptions}
          </p>
          <p
            className={`mt-1.5 text-xs font-medium tabular-nums ${
              pausedSubscriptions > 0 ? 'text-[#B91C1C]' : 'text-[#15803D]'
            }`}
          >
            {pausedSubscriptions > 0
              ? `${pausedSubscriptions} paused`
              : `${activeSubPct}% plan coverage`}
          </p>
        </Link>
      </div>

      {/* Analytics Row: Interactive Recharts Bar Chart + Subscription Donut */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <section className="xl:col-span-8 rounded-xl border border-[#E6E8EC] bg-white p-6 flex flex-col">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h2 className="font-display text-base font-bold text-[#111827]">
                {chartMode === 'venue' ? 'Menu Versions by Restaurant' : 'Uploads Over Last 7 Days'}
              </h2>
              <p className="mt-1 text-xs text-[#5F6B7A]">
                {chartMode === 'venue'
                  ? 'Click any restaurant bar to manage its cloud menu board and history'
                  : 'Daily count of menu board uploads and replacements across all locations'}
              </p>
            </div>

            <div className="inline-flex items-center rounded-lg bg-[#F5F6F8] p-1 border border-[#E6E8EC]">
              <button
                type="button"
                onClick={() => setChartMode('venue')}
                className={`h-8 rounded-md px-3 text-xs font-semibold transition-colors whitespace-nowrap ${
                  chartMode === 'venue'
                    ? 'bg-white text-[#111827] shadow-xs'
                    : 'text-[#5F6B7A] hover:text-[#111827]'
                }`}
              >
                By Venue
              </button>
              <button
                type="button"
                onClick={() => setChartMode('timeline')}
                className={`h-8 rounded-md px-3 text-xs font-semibold transition-colors whitespace-nowrap ${
                  chartMode === 'timeline'
                    ? 'bg-white text-[#111827] shadow-xs'
                    : 'text-[#5F6B7A] hover:text-[#111827]'
                }`}
              >
                Last 7 Days
              </button>
            </div>
          </div>

          {activeChartData.length === 0 ? (
            <div className="mt-6 flex h-64 flex-col items-center justify-center rounded-lg border border-dashed border-[#E6E8EC] bg-[#F5F6F8]/60 text-center px-4">
              <Store className="h-7 w-7 text-[#5F6B7A]" />
              <p className="mt-2 text-sm font-semibold text-[#111827]">No restaurant data yet</p>
              <p className="mt-1 text-xs text-[#5F6B7A]">
                Register your first restaurant to start tracking menu publishing analytics.
              </p>
              <Link
                to="/admin/restaurants"
                className="mt-4 inline-flex h-10 items-center gap-1.5 rounded-lg bg-[#D9531E] px-4 text-xs font-semibold text-white hover:bg-[#B84214]"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add First Restaurant</span>
              </Link>
            </div>
          ) : (
            <div className="mt-6 h-64 w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={activeChartData}
                  margin={{ top: 10, right: 12, left: -16, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E6E8EC" />
                  <XAxis
                    dataKey="name"
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: '#5F6B7A', fontSize: 12, fontFamily: 'JetBrains Mono, monospace' }}
                  />
                  <YAxis
                    allowDecimals={false}
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: '#5F6B7A', fontSize: 12, fontFamily: 'JetBrains Mono, monospace' }}
                  />
                  <Tooltip
                    cursor={{ fill: '#F5F6F8' }}
                    content={({ active, payload }) => {
                      if (!active || !payload?.length) return null;
                      const item = payload[0].payload as {
                        name: string;
                        fullName: string;
                        value: number;
                      };
                      return (
                        <div className="rounded-lg bg-[#111827] px-3 py-2 text-xs text-white shadow-lg">
                          <p className="font-semibold">{item.fullName}</p>
                          <p className="mt-0.5 font-mono text-white/80 tabular-nums">
                            {chartMode === 'venue'
                              ? `Menu Version v${item.value}`
                              : `${item.value} upload${item.value === 1 ? '' : 's'}`}
                          </p>
                        </div>
                      );
                    }}
                  />
                  <Bar
                    dataKey="value"
                    radius={[6, 6, 0, 0]}
                    maxBarSize={44}
                    onClick={(barData) => {
                      if (chartMode === 'venue' && barData?.name) {
                        navigate(`/admin/menus?restaurantId=${encodeURIComponent(String(barData.name))}`);
                      }
                    }}
                    className={chartMode === 'venue' ? 'cursor-pointer' : undefined}
                  >
                    {activeChartData.map((entry) => (
                      <Cell
                        key={entry.name}
                        fill={entry.isPeak ? '#D9531E' : '#CBD5E1'}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>

        {/* Right Summary: Subscription & Display Readiness */}
        <section className="xl:col-span-4 rounded-xl border border-[#E6E8EC] bg-white p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-base font-bold text-[#111827]">
                Display Coverage
              </h2>
              <Link
                to="/admin/subscriptions"
                className="text-xs font-semibold text-[#D9531E] hover:underline whitespace-nowrap"
              >
                Manage plans
              </Link>
            </div>
            <p className="mt-1 text-xs text-[#5F6B7A]">
              Real-time subscription status across registered displays
            </p>

            <div className="relative mx-auto mt-4 h-44 w-44">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={pieData}
                    dataKey="value"
                    innerRadius={56}
                    outerRadius={76}
                    startAngle={90}
                    endAngle={-270}
                    stroke="none"
                    paddingAngle={totalRestaurants > 0 && pausedSubscriptions > 0 ? 3 : 0}
                  >
                    {pieData.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                </PieChart>
              </ResponsiveContainer>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                <span className="font-display text-2xl font-bold text-[#111827] tabular-nums">
                  {activeSubPct}%
                </span>
                <span className="text-[11px] font-medium text-[#5F6B7A]">Subscribed</span>
              </div>
            </div>

            <dl className="mt-4 divide-y divide-[#E6E8EC] border-t border-[#E6E8EC] text-xs">
              <div className="flex items-center justify-between py-2.5">
                <dt className="text-[#5F6B7A]">Active Subscriptions</dt>
                <dd className="font-mono font-semibold text-[#111827] tabular-nums">
                  {activeSubscriptions}
                </dd>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <dt className="text-[#5F6B7A]">Paused Subscriptions</dt>
                <dd className="font-mono font-semibold text-[#111827] tabular-nums">
                  {pausedSubscriptions}
                </dd>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <dt className="text-[#5F6B7A]">Menus Ready to Cast</dt>
                <dd className="font-mono font-semibold text-[#111827] tabular-nums">
                  {venuesWithMenu} / {totalRestaurants}
                </dd>
              </div>
            </dl>
          </div>

          <Link
            to="/admin/displays"
            className="mt-5 flex h-10 w-full items-center justify-center gap-1.5 rounded-lg border border-[#E6E8EC] bg-white px-4 text-sm font-semibold text-[#111827] hover:bg-[#F5F6F8] transition-colors"
          >
            <span>Open Digital Displays</span>
            <ArrowUpRight className="h-4 w-4 text-[#5F6B7A]" />
          </Link>
        </section>
      </div>

      {/* Bottom Row: Recent Updates Table + Locations & Activity */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Recent Menu Updates Table */}
        <section className="xl:col-span-8 rounded-xl border border-[#E6E8EC] bg-white overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-b border-[#E6E8EC]">
            <div>
              <h2 className="font-display text-base font-bold text-[#111827]">
                Recent Menu Board Updates
              </h2>
              <p className="text-xs text-[#5F6B7A]">
                Latest image versions published to cloud object storage
              </p>
            </div>

            <div className="inline-flex items-center rounded-lg bg-[#F5F6F8] p-1 border border-[#E6E8EC]">
              {(['ALL', 'UPLOAD', 'REPLACE'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setTableFilter(tab)}
                  className={`h-8 rounded-md px-3 text-xs font-semibold transition-colors whitespace-nowrap ${
                    tableFilter === tab
                      ? 'bg-white text-[#111827] shadow-xs'
                      : 'text-[#5F6B7A] hover:text-[#111827]'
                  }`}
                >
                  {tab === 'ALL' ? 'All' : tab === 'UPLOAD' ? 'Uploaded' : 'Replaced'}
                </button>
              ))}
            </div>
          </div>

          {filteredUpdates.length === 0 ? (
            <div className="p-10 text-center">
              <FileImage className="mx-auto h-7 w-7 text-[#5F6B7A]" />
              <p className="mt-2 text-sm font-semibold text-[#111827]">
                No menu updates found
              </p>
              <p className="mt-1 text-xs text-[#5F6B7A]">
                Upload a PNG or JPEG menu board to see version history here.
              </p>
              <Link
                to="/admin/menus"
                className="mt-4 inline-flex h-10 items-center rounded-lg bg-[#D9531E] px-4 text-xs font-semibold text-white hover:bg-[#B84214]"
              >
                Open Menu Boards
              </Link>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-[#E6E8EC] bg-[#F5F6F8]/70 text-xs font-medium text-[#5F6B7A]">
                    <th className="px-6 py-3">Restaurant</th>
                    <th className="px-4 py-3">File</th>
                    <th className="px-4 py-3">Updated</th>
                    <th className="px-4 py-3 text-right">Version</th>
                    <th className="px-6 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E6E8EC]">
                  {filteredUpdates.map((item) => {
                    const isReplace = item.action === 'REPLACE';
                    return (
                      <tr key={item.id} className="h-[52px] hover:bg-[#F5F6F8]/70 transition-colors">
                        <td className="px-6 py-2.5 font-mono text-xs font-semibold text-[#111827] whitespace-nowrap">
                          <Link
                            to={`/admin/menus?restaurantId=${encodeURIComponent(item.restaurantId)}`}
                            className="hover:text-[#D9531E]"
                          >
                            {item.restaurantId}
                          </Link>
                        </td>
                        <td className="px-4 py-2.5">
                          <p className="max-w-[210px] truncate text-xs font-semibold text-[#111827]">
                            {item.fileName}
                          </p>
                          <p className="font-mono text-[11px] text-[#5F6B7A] tabular-nums">
                            {formatBytes(item.fileSize)} · {item.storageProvider}
                          </p>
                        </td>
                        <td className="px-4 py-2.5 font-mono text-xs text-[#5F6B7A] tabular-nums whitespace-nowrap">
                          {formatTimestamp(item.uploadedAt)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono text-xs font-semibold text-[#111827] tabular-nums">
                          v{item.version}
                        </td>
                        <td className="px-6 py-2.5 text-right whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1 text-xs font-medium ${
                              isReplace ? 'text-[#B45309]' : 'text-[#15803D]'
                            }`}
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>{isReplace ? 'Replaced' : 'Published'}</span>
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

        {/* Right Column: Top Locations & Audit Feed */}
        <div className="xl:col-span-4 space-y-6">
          <section className="rounded-xl border border-[#E6E8EC] bg-white overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-[#E6E8EC]">
              <h2 className="font-display text-base font-bold text-[#111827]">Locations</h2>
              <Link
                to="/admin/restaurants"
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#D9531E] hover:underline whitespace-nowrap"
              >
                <span>View all</span>
                <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </div>
            {rankedVenues.length === 0 ? (
              <div className="p-6 text-center text-xs text-[#5F6B7A]">
                No locations registered yet.
              </div>
            ) : (
              <ul className="divide-y divide-[#E6E8EC]">
                {rankedVenues.map((venue) => (
                  <li key={venue.restaurantId}>
                    <Link
                      to={`/admin/menus?restaurantId=${encodeURIComponent(venue.restaurantId)}`}
                      className="flex items-center gap-3 px-6 py-3.5 hover:bg-[#F5F6F8]/80 transition-colors"
                    >
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#FFF2EC] font-display text-xs font-bold text-[#D9531E]">
                        {getVenueInitials(venue.name)}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-[#111827]">
                          {venue.name}
                        </p>
                        <p className="mt-0.5 text-xs text-[#5F6B7A] tabular-nums truncate">
                          {venue.restaurantId} · v{venue.currentMenuVersion}
                        </p>
                      </div>
                      <StatusText
                        status={venue.subscriptionStatus}
                        activeLabel="Live"
                        inactiveLabel="Paused"
                      />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="rounded-xl border border-[#E6E8EC] bg-white overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-[#E6E8EC]">
              <h2 className="font-display text-base font-bold text-[#111827]">Recent Activity</h2>
              <Link
                to="/admin/settings"
                className="text-xs font-medium text-[#5F6B7A] hover:text-[#111827] whitespace-nowrap"
              >
                Diagnostics
              </Link>
            </div>
            {data.recentActivities.length === 0 ? (
              <div className="p-6 text-center text-xs text-[#5F6B7A]">
                Admin activity will appear here automatically.
              </div>
            ) : (
              <ul className="divide-y divide-[#E6E8EC]">
                {data.recentActivities.slice(0, 5).map((act) => (
                  <li key={act.id} className="px-6 py-3">
                    <p className="text-xs font-medium text-[#111827] leading-snug">
                      {act.description}
                    </p>
                    <p className="mt-1 font-mono text-[11px] text-[#5F6B7A] tabular-nums">
                      {act.entityId} · {formatTimestamp(act.createdAt)}
                    </p>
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
