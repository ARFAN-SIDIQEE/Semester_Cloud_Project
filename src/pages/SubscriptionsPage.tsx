import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  CreditCard,
  History,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  Store,
  X,
} from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ConfirmModal } from '../components/ConfirmModal';
import { StatusText } from '../components/StatusText';
import { apiClient, extractApiErrorMessage } from '../services/apiClient';
import type {
  ApiSuccessEnvelope,
  PaymentStatus,
  PlanDurationMonths,
  Restaurant,
  SubscriptionItem,
  SubscriptionPlan,
  SubscriptionSummary,
} from '../types/api';
import { formatTimestamp } from '../validators/clientValidators';

const DURATIONS: { value: PlanDurationMonths; label: string }[] = [
  { value: 1, label: '1 Month' },
  { value: 3, label: '3 Months' },
  { value: 6, label: '6 Months' },
  { value: 12, label: '12 Months' },
];

const CURRENCIES = ['USD', 'EUR', 'GBP', 'PKR', 'AED', 'SAR', 'CAD'];

function formatDateOnly(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return iso;
  }
}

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

function daysUntil(expiryIso: string): number {
  const diff = new Date(expiryIso).getTime() - Date.now();
  return Math.ceil(diff / (1000 * 60 * 60 * 24));
}

export function SubscriptionsPage() {
  const [searchParams] = useSearchParams();
  const initialStatus = searchParams.get('status')?.toUpperCase();

  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
  const [legacySubs, setLegacySubs] = useState<SubscriptionItem[]>([]);
  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [summary, setSummary] = useState<SubscriptionSummary | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [viewMode, setViewMode] = useState<'plans' | 'controls'>('plans');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'EXPIRED' | 'PENDING'>(
    initialStatus === 'EXPIRED' || initialStatus === 'PENDING' || initialStatus === 'ACTIVE'
      ? initialStatus
      : 'ALL',
  );
  const [paymentFilter, setPaymentFilter] = useState<'ALL' | PaymentStatus>('ALL');
  const [search, setSearch] = useState('');
  const [sweeping, setSweeping] = useState(false);

  // Create Plan modal
  const [createOpen, setCreateOpen] = useState(false);
  const [createForm, setCreateForm] = useState({
    restaurantId: '',
    durationMonths: 1 as PlanDurationMonths,
    amount: '29',
    currency: 'USD',
    paymentStatus: 'PAID' as PaymentStatus,
    startDate: new Date().toISOString().slice(0, 10),
    notes: '',
  });
  const [savingPlan, setSavingPlan] = useState(false);

  // Renew / Extend modal
  const [renewTarget, setRenewTarget] = useState<SubscriptionPlan | null>(null);
  const [renewForm, setRenewForm] = useState({
    durationMonths: 1 as PlanDurationMonths,
    amount: '29',
    currency: 'USD',
    paymentStatus: 'PAID' as PaymentStatus,
    notes: '',
  });

  // Restaurant History modal
  const [historyTarget, setHistoryTarget] = useState<{
    restaurantId: string;
    restaurantName: string;
    plans: SubscriptionPlan[];
  } | null>(null);

  // Legacy pause/activate toggle
  const [pendingAction, setPendingAction] = useState<{
    sub: SubscriptionItem;
    action: 'activate' | 'deactivate';
  } | null>(null);
  const [busy, setBusy] = useState(false);

  const showNotice = useCallback((msg: string) => {
    setNotice(msg);
    setError(null);
    window.setTimeout(() => {
      setNotice((prev) => (prev === msg ? null : prev));
    }, 4000);
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [plansRes, legacyRes, restRes] = await Promise.all([
        apiClient.get<
          ApiSuccessEnvelope<{ plans: SubscriptionPlan[]; summary: SubscriptionSummary }>
        >('/subscription-plans', {
          params: {
            status: statusFilter,
            paymentStatus: paymentFilter,
            search: search.trim() || undefined,
          },
        }),
        apiClient.get<ApiSuccessEnvelope<{ subscriptions: SubscriptionItem[] }>>('/subscriptions', {
          params: {
            status: 'ALL',
            search: search.trim() || undefined,
          },
        }),
        apiClient.get<ApiSuccessEnvelope<{ items: Restaurant[] }>>('/restaurants', {
          params: { page: 1, limit: 100 },
        }),
      ]);
      setPlans(plansRes.data.data.plans);
      setSummary(plansRes.data.data.summary);
      setLegacySubs(legacyRes.data.data.subscriptions);
      setRestaurants(restRes.data.data.items);
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Failed to load subscriptions.'));
    } finally {
      setLoading(false);
    }
  }, [statusFilter, paymentFilter, search]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleRunExpiryCheck = async () => {
    setSweeping(true);
    setError(null);
    try {
      const res = await apiClient.post<
        ApiSuccessEnvelope<{ expiredCount: number; affectedRestaurants: string[] }>
      >('/subscription-plans/run-expiry');
      const { expiredCount } = res.data.data;
      showNotice(
        expiredCount > 0
          ? `Expiry check completed: ${expiredCount} subscription(s) marked expired and displays paused.`
          : 'Expiry check completed: all active subscriptions are up to date.',
      );
      await loadData();
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Failed to run expiry check.'));
    } finally {
      setSweeping(false);
    }
  };

  const openCreatePlan = () => {
    setCreateForm({
      restaurantId: restaurants[0]?.restaurantId || '',
      durationMonths: 1,
      amount: '29',
      currency: 'USD',
      paymentStatus: 'PAID',
      startDate: new Date().toISOString().slice(0, 10),
      notes: '',
    });
    setCreateOpen(true);
  };

  const handleCreatePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericAmount = Number(createForm.amount);
    if (!createForm.restaurantId) {
      setError('Select a restaurant for this subscription.');
      return;
    }
    if (Number.isNaN(numericAmount) || numericAmount < 0) {
      setError('Enter a valid payment amount.');
      return;
    }
    setSavingPlan(true);
    setError(null);
    try {
      await apiClient.post('/subscription-plans', {
        restaurantId: createForm.restaurantId,
        durationMonths: createForm.durationMonths,
        amount: numericAmount,
        currency: createForm.currency,
        paymentStatus: createForm.paymentStatus,
        startDate: new Date(`${createForm.startDate}T00:00:00.000Z`).toISOString(),
        notes: createForm.notes.trim(),
      });
      setCreateOpen(false);
      showNotice(
        `Created ${createForm.durationMonths}-month subscription for ${createForm.restaurantId}.`,
      );
      await loadData();
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Failed to create subscription plan.'));
    } finally {
      setSavingPlan(false);
    }
  };

  const openRenewModal = (plan: SubscriptionPlan) => {
    setRenewTarget(plan);
    setRenewForm({
      durationMonths: plan.durationMonths,
      amount: String(plan.amount),
      currency: plan.currency || 'USD',
      paymentStatus: 'PAID',
      notes: `Renewed from ${formatDateOnly(plan.expiryDate)}`,
    });
  };

  const handleRenewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renewTarget) return;
    const numericAmount = Number(renewForm.amount);
    if (Number.isNaN(numericAmount) || numericAmount < 0) {
      setError('Enter a valid renewal amount.');
      return;
    }
    setSavingPlan(true);
    setError(null);
    try {
      await apiClient.post(
        `/subscription-plans/${encodeURIComponent(renewTarget.id)}/renew`,
        {
          durationMonths: renewForm.durationMonths,
          amount: numericAmount,
          currency: renewForm.currency,
          paymentStatus: renewForm.paymentStatus,
          notes: renewForm.notes.trim(),
        },
      );
      const restName = renewTarget.restaurantName;
      setRenewTarget(null);
      showNotice(
        `Subscription renewed for ${restName} (${renewForm.durationMonths} mo). Digital display reactivated.`,
      );
      await loadData();
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Failed to renew subscription.'));
    } finally {
      setSavingPlan(false);
    }
  };

  const handleMarkPaid = async (plan: SubscriptionPlan) => {
    setError(null);
    try {
      await apiClient.patch(`/subscription-plans/${encodeURIComponent(plan.id)}/payment`, {
        paymentStatus: 'PAID',
        notes: 'Payment confirmed by administrator',
      });
      showNotice(`Payment confirmed for ${plan.restaurantName}. Display activated.`);
      await loadData();
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Failed to update payment status.'));
    }
  };

  const openHistory = async (restaurantId: string, restaurantName: string) => {
    setError(null);
    try {
      const res = await apiClient.get<ApiSuccessEnvelope<{ plans: SubscriptionPlan[] }>>(
        `/restaurants/${encodeURIComponent(restaurantId)}/subscription-plans`,
      );
      setHistoryTarget({
        restaurantId,
        restaurantName,
        plans: res.data.data.plans,
      });
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Failed to load subscription history.'));
    }
  };

  const executeToggle = async () => {
    if (!pendingAction) return;
    setBusy(true);
    setError(null);
    try {
      const { sub, action } = pendingAction;
      await apiClient.patch(`/subscriptions/${sub.id}/${action}`, {
        notes:
          action === 'activate'
            ? 'Subscription activated by administrator'
            : 'Subscription deactivated by administrator',
      });
      setPendingAction(null);
      await loadData();
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Failed to update subscription status.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Feedback Banners */}
      {notice && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-[#15803D]"
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{notice}</span>
          </div>
          <button type="button" onClick={() => setNotice(null)} aria-label="Dismiss message">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-[#B91C1C]"
        >
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)} aria-label="Dismiss error">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Expired Alert Banner */}
      {summary && summary.expiredSubscriptions > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-5 py-3.5">
          <div className="flex items-center gap-3 text-sm text-[#B91C1C]">
            <ShieldAlert className="h-5 w-5 shrink-0" />
            <span>
              <strong>Subscription Expired:</strong> {summary.expiredSubscriptions} restaurant
              {summary.expiredSubscriptions === 1 ? ' has' : 's have'} an expired subscription and
              their public digital display is currently disabled.
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              setViewMode('plans');
              setStatusFilter('EXPIRED');
            }}
            className="h-9 rounded-lg bg-[#B91C1C] px-3.5 text-xs font-semibold text-white hover:bg-red-800 whitespace-nowrap"
          >
            View Expired
          </button>
        </div>
      )}

      {/* 5 KPI Cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <div className="rounded-xl border border-[#E6E8EC] bg-white p-4">
          <div className="flex items-center justify-between text-[#5F6B7A]">
            <span className="text-xs font-medium">Total Restaurants</span>
            <Store className="h-4 w-4" />
          </div>
          <p className="mt-2 font-display text-2xl font-bold text-[#111827] tabular-nums">
            {summary?.totalRestaurants ?? restaurants.length}
          </p>
        </div>

        <div className="rounded-xl border border-[#E6E8EC] bg-white p-4">
          <div className="flex items-center justify-between text-[#15803D]">
            <span className="text-xs font-medium">Active Plans</span>
            <CheckCircle2 className="h-4 w-4" />
          </div>
          <p className="mt-2 font-display text-2xl font-bold text-[#111827] tabular-nums">
            {summary?.activeSubscriptions ?? 0}
          </p>
        </div>

        <div className="rounded-xl border border-[#E6E8EC] bg-white p-4">
          <div className="flex items-center justify-between text-[#B91C1C]">
            <span className="text-xs font-medium">Expired</span>
            <ShieldAlert className="h-4 w-4" />
          </div>
          <p className="mt-2 font-display text-2xl font-bold text-[#B91C1C] tabular-nums">
            {summary?.expiredSubscriptions ?? 0}
          </p>
        </div>

        <div className="rounded-xl border border-[#E6E8EC] bg-white p-4">
          <div className="flex items-center justify-between text-[#B45309]">
            <span className="text-xs font-medium">Pending Payments</span>
            <CreditCard className="h-4 w-4" />
          </div>
          <p className="mt-2 font-display text-2xl font-bold text-[#111827] tabular-nums">
            {summary?.pendingPayments ?? 0}
          </p>
        </div>

        <div className="col-span-2 lg:col-span-1 rounded-xl border border-[#E6E8EC] bg-white p-4">
          <div className="flex items-center justify-between text-[#D9531E]">
            <span className="text-xs font-medium">Expiring ≤ 7d</span>
            <CalendarClock className="h-4 w-4" />
          </div>
          <p className="mt-2 font-display text-2xl font-bold text-[#111827] tabular-nums">
            {summary?.expiringSoon ?? 0}
          </p>
        </div>
      </div>

      {/* View Switch & Primary Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center rounded-lg border border-[#E6E8EC] bg-white p-1">
          <button
            type="button"
            onClick={() => setViewMode('plans')}
            className={`h-9 rounded-md px-3.5 text-xs font-semibold transition-colors whitespace-nowrap ${
              viewMode === 'plans'
                ? 'bg-[#FFF2EC] text-[#D9531E]'
                : 'text-[#5F6B7A] hover:text-[#111827]'
            }`}
          >
            Subscription Plans ({plans.length})
          </button>
          <button
            type="button"
            onClick={() => setViewMode('controls')}
            className={`h-9 rounded-md px-3.5 text-xs font-semibold transition-colors whitespace-nowrap ${
              viewMode === 'controls'
                ? 'bg-[#FFF2EC] text-[#D9531E]'
                : 'text-[#5F6B7A] hover:text-[#111827]'
            }`}
          >
            Display Access Toggles ({legacySubs.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={sweeping}
            onClick={handleRunExpiryCheck}
            className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#E6E8EC] bg-white px-3.5 text-xs font-semibold text-[#111827] hover:bg-[#F5F6F8] disabled:opacity-60"
          >
            <AlertTriangle className="h-3.5 w-3.5 text-[#B45309]" />
            <span>{sweeping ? 'Checking...' : 'Run Expiry Check'}</span>
          </button>
          <button
            type="button"
            onClick={loadData}
            className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#E6E8EC] bg-white px-3.5 text-xs font-semibold text-[#111827] hover:bg-[#F5F6F8]"
          >
            <RefreshCw className="h-3.5 w-3.5 text-[#5F6B7A]" />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={openCreatePlan}
            disabled={restaurants.length === 0}
            className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#D9531E] px-4 text-xs font-semibold text-white hover:bg-[#B84214] disabled:opacity-50"
          >
            <Plus className="h-4 w-4" />
            <span>New Subscription</span>
          </button>
        </div>
      </div>

      {/* Filters Toolbar */}
      <div className="flex flex-col gap-3 rounded-xl border border-[#E6E8EC] bg-white p-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-1 flex-wrap items-center gap-3">
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5F6B7A]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search restaurant ID or name..."
              className="h-10 w-full rounded-lg border border-[#E6E8EC] bg-[#F5F6F8] pl-9 pr-3 text-sm text-[#111827] placeholder:text-[#5F6B7A] focus:border-[#D9531E] focus:bg-white focus:outline-none"
            />
          </div>

          {viewMode === 'plans' && (
            <>
              <div className="inline-flex items-center rounded-lg bg-[#F5F6F8] p-1 border border-[#E6E8EC]">
                {(['ALL', 'ACTIVE', 'EXPIRED', 'PENDING'] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setStatusFilter(tab)}
                    className={`h-8 rounded-md px-3 text-xs font-semibold transition-colors whitespace-nowrap ${
                      statusFilter === tab
                        ? 'bg-white text-[#111827] shadow-xs'
                        : 'text-[#5F6B7A] hover:text-[#111827]'
                    }`}
                  >
                    {tab === 'ALL'
                      ? 'All'
                      : tab === 'ACTIVE'
                        ? 'Active'
                        : tab === 'EXPIRED'
                          ? 'Expired'
                          : 'Pending'}
                  </button>
                ))}
              </div>

              <select
                value={paymentFilter}
                onChange={(e) => setPaymentFilter(e.target.value as 'ALL' | PaymentStatus)}
                aria-label="Filter by payment status"
                className="h-10 rounded-lg border border-[#E6E8EC] bg-[#F5F6F8] px-3 text-sm text-[#111827] focus:border-[#D9531E] focus:bg-white focus:outline-none"
              >
                <option value="ALL">All Payments</option>
                <option value="PAID">Paid</option>
                <option value="PENDING">Pending</option>
                <option value="OVERDUE">Overdue</option>
              </select>
            </>
          )}
        </div>
      </div>

      {/* Plans Table */}
      {viewMode === 'plans' ? (
        <div className="rounded-xl border border-[#E6E8EC] bg-white overflow-hidden">
          {loading ? (
            <div className="p-6 space-y-3">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="h-12 w-full rounded-lg bg-[#F5F6F8] animate-pulse" />
              ))}
            </div>
          ) : plans.length === 0 ? (
            <div className="p-12 text-center">
              <CreditCard className="mx-auto h-9 w-9 text-[#5F6B7A]" />
              <p className="mt-3 font-display text-base font-bold text-[#111827]">
                No timed subscription plans yet
              </p>
              <p className="mx-auto mt-1 max-w-md text-sm text-[#5F6B7A]">
                Create a 1, 3, 6, or 12-month subscription plan with automatic expiry enforcement
                and payment tracking.
              </p>
              {restaurants.length > 0 ? (
                <button
                  type="button"
                  onClick={openCreatePlan}
                  className="mt-5 inline-flex h-10 items-center gap-2 rounded-lg bg-[#D9531E] px-4 text-sm font-semibold text-white hover:bg-[#B84214]"
                >
                  <Plus className="h-4 w-4" />
                  <span>Create First Subscription</span>
                </button>
              ) : (
                <Link
                  to="/admin/restaurants"
                  className="mt-5 inline-flex h-10 items-center rounded-lg bg-[#D9531E] px-4 text-sm font-semibold text-white hover:bg-[#B84214]"
                >
                  Manage Restaurants
                </Link>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-[#E6E8EC] bg-[#F5F6F8]/70 text-xs font-medium text-[#5F6B7A]">
                    <th className="px-6 py-3">Restaurant</th>
                    <th className="px-4 py-3">Duration</th>
                    <th className="px-4 py-3">Start → Expiry</th>
                    <th className="px-4 py-3 text-right">Amount</th>
                    <th className="px-4 py-3">Payment</th>
                    <th className="px-4 py-3">Plan Status</th>
                    <th className="px-6 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E6E8EC]">
                  {plans.map((plan) => {
                    const remaining = daysUntil(plan.expiryDate);
                    const isExpired = plan.status === 'EXPIRED';
                    const isSoon = plan.status === 'ACTIVE' && remaining <= 7 && remaining >= 0;
                    return (
                      <tr key={plan.id} className="hover:bg-[#F5F6F8]/70 transition-colors">
                        <td className="px-6 py-3.5">
                          <p className="font-semibold text-[#111827]">{plan.restaurantName}</p>
                          <p className="font-mono text-[11px] text-[#5F6B7A]">
                            {plan.restaurantId} · {plan.action}
                          </p>
                        </td>
                        <td className="px-4 py-3.5 font-medium text-[#111827] whitespace-nowrap">
                          {plan.durationMonths} {plan.durationMonths === 1 ? 'Month' : 'Months'}
                        </td>
                        <td className="px-4 py-3.5 text-xs whitespace-nowrap">
                          <p className="font-mono text-[#111827] tabular-nums">
                            {formatDateOnly(plan.startDate)} → {formatDateOnly(plan.expiryDate)}
                          </p>
                          {isExpired ? (
                            <p className="mt-0.5 font-semibold text-[#B91C1C]">
                              Subscription Expired
                            </p>
                          ) : isSoon ? (
                            <p className="mt-0.5 font-semibold text-[#B45309]">
                              Expires in {remaining} day{remaining === 1 ? '' : 's'}
                            </p>
                          ) : (
                            <p className="mt-0.5 text-[#5F6B7A] tabular-nums">
                              {remaining > 0 ? `${remaining} days left` : 'Ends today'}
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono text-xs font-semibold text-[#111827] tabular-nums whitespace-nowrap">
                          {formatMoney(plan.amount, plan.currency)}
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <span
                            className={`text-xs font-semibold ${
                              plan.paymentStatus === 'PAID'
                                ? 'text-[#15803D]'
                                : plan.paymentStatus === 'OVERDUE'
                                  ? 'text-[#B91C1C]'
                                  : 'text-[#B45309]'
                            }`}
                          >
                            {plan.paymentStatus === 'PAID'
                              ? 'Paid'
                              : plan.paymentStatus === 'OVERDUE'
                                ? 'Overdue'
                                : 'Pending'}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <StatusText
                            status={
                              plan.status === 'ACTIVE'
                                ? 'ACTIVE'
                                : plan.status === 'PENDING'
                                  ? 'PENDING'
                                  : 'INACTIVE'
                            }
                            activeLabel="Active"
                            inactiveLabel="Subscription Expired"
                          />
                        </td>
                        <td className="px-6 py-3.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            {plan.paymentStatus !== 'PAID' && (
                              <button
                                type="button"
                                onClick={() => handleMarkPaid(plan)}
                                className="h-8 rounded-lg border border-emerald-200 bg-white px-2.5 text-xs font-semibold text-[#15803D] hover:bg-emerald-50"
                              >
                                Mark Paid
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openRenewModal(plan)}
                              className="inline-flex h-8 items-center gap-1 rounded-lg bg-[#D9531E] px-2.5 text-xs font-semibold text-white hover:bg-[#B84214]"
                            >
                              <RotateCcw className="h-3 w-3" />
                              <span>Renew</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => openHistory(plan.restaurantId, plan.restaurantName)}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#E6E8EC] bg-white text-[#5F6B7A] hover:bg-[#F5F6F8] hover:text-[#111827]"
                              title="View subscription history"
                              aria-label={`History for ${plan.restaurantName}`}
                            >
                              <History className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        /* Legacy Instant Display Access Toggle Table (preserved) */
        <div className="rounded-xl border border-[#E6E8EC] bg-white overflow-hidden">
          {loading ? (
            <div className="p-6 space-y-3">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="h-12 w-full rounded-lg bg-[#F5F6F8] animate-pulse" />
              ))}
            </div>
          ) : legacySubs.length === 0 ? (
            <div className="p-12 text-center">
              <p className="font-display text-base font-semibold text-[#111827]">
                No restaurants registered yet
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-[#E6E8EC] bg-[#F5F6F8]/70 text-xs font-medium text-[#5F6B7A]">
                    <th className="px-6 py-3">ID</th>
                    <th className="px-4 py-3">Restaurant</th>
                    <th className="px-4 py-3">Display Access</th>
                    <th className="px-4 py-3">Last Updated</th>
                    <th className="px-4 py-3">Updated By</th>
                    <th className="px-6 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E6E8EC]">
                  {legacySubs.map((sub) => (
                    <tr key={sub.id} className="hover:bg-[#F5F6F8]/70 transition-colors">
                      <td className="px-6 py-3.5 font-mono text-xs font-semibold text-[#111827] whitespace-nowrap">
                        {sub.restaurantId}
                      </td>
                      <td className="px-4 py-3.5 font-semibold text-[#111827]">
                        {sub.restaurantName}
                      </td>
                      <td className="px-4 py-3.5">
                        <StatusText
                          status={sub.status}
                          activeLabel="Active"
                          inactiveLabel="Paused"
                        />
                      </td>
                      <td className="px-4 py-3.5 font-mono text-xs text-[#5F6B7A] tabular-nums whitespace-nowrap">
                        {formatTimestamp(sub.updatedAt)}
                      </td>
                      <td className="px-4 py-3.5 text-xs text-[#5F6B7A]">{sub.updatedBy}</td>
                      <td className="px-6 py-3.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openHistory(sub.restaurantId, sub.restaurantName)}
                            className="inline-flex h-9 items-center gap-1 rounded-lg border border-[#E6E8EC] bg-white px-3 text-xs font-semibold text-[#111827] hover:bg-[#F5F6F8]"
                          >
                            <History className="h-3.5 w-3.5 text-[#5F6B7A]" />
                            <span>History</span>
                          </button>
                          {sub.status === 'ACTIVE' ? (
                            <button
                              type="button"
                              onClick={() => setPendingAction({ sub, action: 'deactivate' })}
                              className="h-9 rounded-lg border border-red-200 bg-white px-3.5 text-xs font-semibold text-[#B91C1C] hover:bg-red-50 transition-colors whitespace-nowrap"
                            >
                              Pause Plan
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setPendingAction({ sub, action: 'activate' })}
                              className="h-9 rounded-lg bg-[#D9531E] px-3.5 text-xs font-semibold text-white hover:bg-[#B84214] transition-colors whitespace-nowrap"
                            >
                              Activate
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Create Subscription Plan Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#111827]/50 p-4 backdrop-blur-[2px]">
          <form
            onSubmit={handleCreatePlan}
            className="w-full max-w-md rounded-2xl border border-[#E6E8EC] bg-white p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-[#111827]">
                Create Subscription Plan
              </h3>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="rounded-lg p-1.5 text-[#5F6B7A] hover:bg-[#F5F6F8]"
                aria-label="Close modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#111827]">Restaurant</label>
              <select
                required
                value={createForm.restaurantId}
                onChange={(e) => setCreateForm((f) => ({ ...f, restaurantId: e.target.value }))}
                className="mt-1.5 h-10 w-full rounded-lg border border-[#E6E8EC] bg-white px-3 text-sm focus:border-[#D9531E] focus:outline-none"
              >
                {restaurants.map((r) => (
                  <option key={r.restaurantId} value={r.restaurantId}>
                    {r.name} ({r.restaurantId})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#111827]">Duration</label>
              <div className="mt-1.5 grid grid-cols-4 gap-2">
                {DURATIONS.map((d) => (
                  <button
                    key={d.value}
                    type="button"
                    onClick={() => setCreateForm((f) => ({ ...f, durationMonths: d.value }))}
                    className={`h-9 rounded-lg border text-xs font-semibold transition-colors ${
                      createForm.durationMonths === d.value
                        ? 'border-[#D9531E] bg-[#FFF2EC] text-[#D9531E]'
                        : 'border-[#E6E8EC] bg-white text-[#5F6B7A] hover:text-[#111827]'
                    }`}
                  >
                    {d.value} mo
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#111827]">Amount</label>
                <input
                  type="number"
                  required
                  min={0}
                  step="0.01"
                  value={createForm.amount}
                  onChange={(e) => setCreateForm((f) => ({ ...f, amount: e.target.value }))}
                  className="mt-1.5 h-10 w-full rounded-lg border border-[#E6E8EC] px-3 font-mono text-sm focus:border-[#D9531E] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#111827]">Currency</label>
                <select
                  value={createForm.currency}
                  onChange={(e) => setCreateForm((f) => ({ ...f, currency: e.target.value }))}
                  className="mt-1.5 h-10 w-full rounded-lg border border-[#E6E8EC] bg-white px-3 text-sm focus:border-[#D9531E] focus:outline-none"
                >
                  {CURRENCIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#111827]">Start Date</label>
                <input
                  type="date"
                  required
                  value={createForm.startDate}
                  onChange={(e) => setCreateForm((f) => ({ ...f, startDate: e.target.value }))}
                  className="mt-1.5 h-10 w-full rounded-lg border border-[#E6E8EC] px-3 text-sm focus:border-[#D9531E] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#111827]">Payment Status</label>
                <select
                  value={createForm.paymentStatus}
                  onChange={(e) =>
                    setCreateForm((f) => ({ ...f, paymentStatus: e.target.value as PaymentStatus }))
                  }
                  className="mt-1.5 h-10 w-full rounded-lg border border-[#E6E8EC] bg-white px-3 text-sm focus:border-[#D9531E] focus:outline-none"
                >
                  <option value="PAID">Paid (activates display)</option>
                  <option value="PENDING">Pending</option>
                  <option value="OVERDUE">Overdue</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#111827]">Notes (Optional)</label>
              <input
                type="text"
                value={createForm.notes}
                onChange={(e) => setCreateForm((f) => ({ ...f, notes: e.target.value }))}
                placeholder="Invoice reference or payment note"
                className="mt-1.5 h-10 w-full rounded-lg border border-[#E6E8EC] px-3 text-sm focus:border-[#D9531E] focus:outline-none"
              />
            </div>

            <div className="flex justify-end gap-2.5 border-t border-[#E6E8EC] pt-4">
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="h-10 rounded-lg border border-[#E6E8EC] px-4 text-xs font-semibold text-[#111827] hover:bg-[#F5F6F8]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingPlan}
                className="h-10 rounded-lg bg-[#D9531E] px-5 text-xs font-semibold text-white hover:bg-[#B84214] disabled:opacity-60"
              >
                {savingPlan ? 'Creating...' : 'Create Subscription'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Renew / Extend Modal */}
      {renewTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#111827]/50 p-4 backdrop-blur-[2px]">
          <form
            onSubmit={handleRenewSubmit}
            className="w-full max-w-md rounded-2xl border border-[#E6E8EC] bg-white p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-display text-lg font-bold text-[#111827]">
                  Renew Subscription
                </h3>
                <p className="text-xs text-[#5F6B7A]">
                  {renewTarget.restaurantName} ({renewTarget.restaurantId})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRenewTarget(null)}
                className="rounded-lg p-1.5 text-[#5F6B7A] hover:bg-[#F5F6F8]"
                aria-label="Close modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#111827]">Renewal Duration</label>
              <div className="mt-1.5 grid grid-cols-4 gap-2">
                {DURATIONS.map((d) => (
                  <button
                    key={d.value}
                    type="button"
                    onClick={() => setRenewForm((f) => ({ ...f, durationMonths: d.value }))}
                    className={`h-9 rounded-lg border text-xs font-semibold transition-colors ${
                      renewForm.durationMonths === d.value
                        ? 'border-[#D9531E] bg-[#FFF2EC] text-[#D9531E]'
                        : 'border-[#E6E8EC] bg-white text-[#5F6B7A] hover:text-[#111827]'
                    }`}
                  >
                    {d.value} mo
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#111827]">Amount</label>
                <input
                  type="number"
                  required
                  min={0}
                  step="0.01"
                  value={renewForm.amount}
                  onChange={(e) => setRenewForm((f) => ({ ...f, amount: e.target.value }))}
                  className="mt-1.5 h-10 w-full rounded-lg border border-[#E6E8EC] px-3 font-mono text-sm focus:border-[#D9531E] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#111827]">Payment Status</label>
                <select
                  value={renewForm.paymentStatus}
                  onChange={(e) =>
                    setRenewForm((f) => ({ ...f, paymentStatus: e.target.value as PaymentStatus }))
                  }
                  className="mt-1.5 h-10 w-full rounded-lg border border-[#E6E8EC] bg-white px-3 text-sm focus:border-[#D9531E] focus:outline-none"
                >
                  <option value="PAID">Paid (reactivates display)</option>
                  <option value="PENDING">Pending</option>
                  <option value="OVERDUE">Overdue</option>
                </select>
              </div>
            </div>

            <p className="rounded-lg bg-[#F5F6F8] px-3 py-2 text-xs text-[#5F6B7A]">
              {renewTarget.status === 'ACTIVE'
                ? `Active plan: renewal will extend seamlessly from ${formatDateOnly(renewTarget.expiryDate)}.`
                : 'Expired plan: renewal will start immediately from today and reactivate the digital display once marked Paid.'}
            </p>

            <div>
              <label className="block text-xs font-semibold text-[#111827]">Notes</label>
              <input
                type="text"
                value={renewForm.notes}
                onChange={(e) => setRenewForm((f) => ({ ...f, notes: e.target.value }))}
                className="mt-1.5 h-10 w-full rounded-lg border border-[#E6E8EC] px-3 text-sm focus:border-[#D9531E] focus:outline-none"
              />
            </div>

            <div className="flex justify-end gap-2.5 border-t border-[#E6E8EC] pt-4">
              <button
                type="button"
                onClick={() => setRenewTarget(null)}
                className="h-10 rounded-lg border border-[#E6E8EC] px-4 text-xs font-semibold text-[#111827] hover:bg-[#F5F6F8]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingPlan}
                className="h-10 rounded-lg bg-[#D9531E] px-5 text-xs font-semibold text-white hover:bg-[#B84214] disabled:opacity-60"
              >
                {savingPlan ? 'Renewing...' : 'Confirm Renewal'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Per-Restaurant Subscription History Modal */}
      {historyTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#111827]/50 p-4 backdrop-blur-[2px]">
          <div className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-[#E6E8EC] bg-white p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-display text-lg font-bold text-[#111827]">
                  Subscription History
                </h3>
                <p className="text-xs text-[#5F6B7A]">
                  {historyTarget.restaurantName} ({historyTarget.restaurantId})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setHistoryTarget(null)}
                className="rounded-lg p-1.5 text-[#5F6B7A] hover:bg-[#F5F6F8]"
                aria-label="Close modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {historyTarget.plans.length === 0 ? (
              <p className="py-8 text-center text-sm text-[#5F6B7A]">
                No timed subscription plans recorded yet for this restaurant.
              </p>
            ) : (
              <div className="divide-y divide-[#E6E8EC] rounded-xl border border-[#E6E8EC]">
                {historyTarget.plans.map((p) => (
                  <div
                    key={p.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-[#111827]">
                        {p.durationMonths} Month{p.durationMonths > 1 ? 's' : ''} · {p.action}
                      </p>
                      <p className="mt-0.5 font-mono text-[#5F6B7A] tabular-nums">
                        {formatDateOnly(p.startDate)} → {formatDateOnly(p.expiryDate)}
                      </p>
                      {p.notes && <p className="mt-0.5 text-[#5F6B7A]">{p.notes}</p>}
                    </div>
                    <div className="text-right">
                      <p className="font-mono font-semibold text-[#111827] tabular-nums">
                        {formatMoney(p.amount, p.currency)} · {p.paymentStatus}
                      </p>
                      <div className="mt-1 flex justify-end">
                        <StatusText
                          status={
                            p.status === 'ACTIVE'
                              ? 'ACTIVE'
                              : p.status === 'PENDING'
                                ? 'PENDING'
                                : 'INACTIVE'
                          }
                          activeLabel="Active"
                          inactiveLabel="Subscription Expired"
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(pendingAction)}
        title={
          pendingAction?.action === 'deactivate'
            ? 'Pause Restaurant Subscription?'
            : 'Activate Restaurant Subscription?'
        }
        description={
          pendingAction?.action === 'deactivate'
            ? `Pausing the subscription for ${pendingAction.sub.restaurantName} (${pendingAction.sub.restaurantId}) immediately blocks its customer display (/display/${pendingAction.sub.restaurantId}) and stops menu uploads.`
            : `Activating the subscription for ${pendingAction?.sub.restaurantName} (${pendingAction?.sub.restaurantId}) restores its live display and menu publishing access.`
        }
        confirmLabel={pendingAction?.action === 'deactivate' ? 'Pause Plan' : 'Activate'}
        variant={pendingAction?.action === 'deactivate' ? 'danger' : 'primary'}
        busy={busy}
        onConfirm={executeToggle}
        onCancel={() => setPendingAction(null)}
      />
    </div>
  );
}
