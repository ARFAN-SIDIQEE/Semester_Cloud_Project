import {
  AlertTriangle,
  CheckCircle2,
  CreditCard,
  ExternalLink,
  Eye,
  EyeOff,
  ImagePlus,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  Monitor,
  RefreshCw,
  ShieldAlert,
  Store,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { DynamicMenuEditor } from '../components/DynamicMenuEditor';
import { NoInternetView, useNetworkStatus } from '../components/NoInternetState';
import { StatusText } from '../components/StatusText';
import { useCustomerAuth } from '../hooks/useCustomerAuth';
import { extractApiErrorMessage } from '../services/apiClient';
import { customerApiClient } from '../services/customerApiClient';
import type { ApiSuccessEnvelope, CustomerDashboardPayload } from '../types/api';
import { validateStrongPassword } from '../validators/clientValidators';

type PortalTab = 'overview' | 'menu' | 'profile' | 'subscription' | 'security';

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

export function CustomerDashboardPage() {
  const { customer, logout, refreshSession } = useCustomerAuth();
  const { isOffline } = useNetworkStatus();
  const navigate = useNavigate();

  const [tab, setTab] = useState<PortalTab>('overview');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [data, setData] = useState<CustomerDashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Password change form
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [pwBusy, setPwBusy] = useState(false);
  const [pwNotice, setPwNotice] = useState<string | null>(null);
  const [pwError, setPwError] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await customerApiClient.get<ApiSuccessEnvelope<CustomerDashboardPayload>>(
        '/customer/dashboard',
      );
      setData(res.data.data);
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Failed to load your restaurant dashboard.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const handleLogout = async () => {
    await logout();
    navigate('/customer/login', { replace: true });
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwError(null);
    setPwNotice(null);

    if (!currentPassword) {
      setPwError('Enter your current password.');
      return;
    }
    const passErr = validateStrongPassword(newPassword);
    if (passErr) {
      setPwError(passErr);
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwError('New password and confirmation do not match.');
      return;
    }

    setPwBusy(true);
    try {
      await customerApiClient.post('/customer/auth/change-password', {
        currentPassword,
        newPassword,
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPwNotice('Your password has been updated.');
    } catch (err) {
      setPwError(extractApiErrorMessage(err, 'Failed to change password.'));
    } finally {
      setPwBusy(false);
    }
  };

  const navItems: { id: PortalTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'menu', label: 'Menu & Items', icon: UtensilsCrossed },
    { id: 'profile', label: 'Restaurant & Backdrop', icon: ImagePlus },
    { id: 'subscription', label: 'Subscription', icon: CreditCard },
    { id: 'security', label: 'Account Security', icon: KeyRound },
  ];

  const renderSidebarContent = (closeDrawer = false) => (
    <div className="flex h-full flex-col border-r border-[#E6E8EC] bg-white">
      <div className="flex h-16 shrink-0 items-center justify-between border-b border-[#E6E8EC] px-4">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#D9531E] text-white">
            <Store className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <p className="font-display text-sm font-bold text-[#111827] truncate">
              {data?.restaurant.name || customer?.restaurantId || 'My Restaurant'}
            </p>
            <p className="font-mono text-[10px] text-[#5F6B7A] truncate">
              Owner Portal · {customer?.restaurantId}
            </p>
          </div>
        </div>
        {closeDrawer && (
          <button
            type="button"
            onClick={() => setMobileNavOpen(false)}
            className="rounded-lg p-1.5 text-[#5F6B7A] hover:bg-[#F5F6F8] lg:hidden"
            aria-label="Close navigation"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      <nav className="flex-1 space-y-1 px-3 py-4">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setTab(item.id);
                setMobileNavOpen(false);
              }}
              className={`flex h-10 w-full items-center gap-3 rounded-lg px-3 text-sm transition-colors ${
                active
                  ? 'bg-[#FFF2EC] text-[#D9531E] font-semibold'
                  : 'text-[#5F6B7A] font-medium hover:bg-[#F5F6F8] hover:text-[#111827]'
              }`}
            >
              <Icon className="h-[18px] w-[18px] shrink-0" />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="border-t border-[#E6E8EC] p-3 space-y-1">
        {data && (
          <a
            href={data.displayUrl}
            target="_blank"
            rel="noreferrer"
            className="flex h-10 w-full items-center gap-3 rounded-lg px-3 text-sm font-medium text-[#111827] hover:bg-[#F5F6F8]"
          >
            <Monitor className="h-[18px] w-[18px] text-[#D9531E] shrink-0" />
            <span className="truncate">Preview Display</span>
            <ExternalLink className="ml-auto h-3.5 w-3.5 text-[#5F6B7A]" />
          </a>
        )}
        <button
          type="button"
          onClick={handleLogout}
          className="flex h-10 w-full items-center gap-3 rounded-lg px-3 text-sm font-medium text-[#5F6B7A] hover:bg-[#FEF2F2] hover:text-[#B91C1C]"
        >
          <LogOut className="h-[18px] w-[18px] shrink-0" />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );

  const isExpired = Boolean(data?.subscription.isExpired);

  return (
    <div className="min-h-screen bg-[#F5F6F8] text-[#111827] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block lg:w-[252px] lg:shrink-0 lg:sticky lg:top-0 lg:h-screen">
        {renderSidebarContent(false)}
      </aside>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-[#111827]/45"
            onClick={() => setMobileNavOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-50 w-[264px] max-w-[85vw] h-full shadow-2xl">
            {renderSidebarContent(true)}
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex flex-1 flex-col min-w-0">
        <header className="sticky top-0 z-20 flex h-16 shrink-0 items-center justify-between gap-4 border-b border-[#E6E8EC] bg-white px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#E6E8EC] text-[#5F6B7A] hover:bg-[#F5F6F8] lg:hidden shrink-0"
              aria-label="Open menu"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <p className="font-display text-base font-bold text-[#111827] truncate">
                {navItems.find((n) => n.id === tab)?.label}
              </p>
              <p className="hidden sm:block text-xs text-[#5F6B7A] truncate">
                Signed in as {customer?.email}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                loadDashboard();
                refreshSession();
              }}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#E6E8EC] bg-white px-3 text-xs font-semibold text-[#111827] hover:bg-[#F5F6F8]"
            >
              <RefreshCw className="h-3.5 w-3.5 text-[#5F6B7A]" />
              <span className="hidden sm:inline">Refresh</span>
            </button>
            {data && (
              <a
                href={data.displayUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#D9531E] px-3.5 text-xs font-semibold text-white hover:bg-[#B84214]"
              >
                <Monitor className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Preview Screen</span>
              </a>
            )}
          </div>
        </header>

        <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-[1280px] space-y-6">
            {isOffline ? (
              <NoInternetView compact onRetry={loadDashboard} />
            ) : loading && !data ? (
              <div className="space-y-4">
                <div className="h-24 rounded-xl border border-[#E6E8EC] bg-white animate-pulse" />
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div className="h-28 rounded-xl border border-[#E6E8EC] bg-white animate-pulse" />
                  <div className="h-28 rounded-xl border border-[#E6E8EC] bg-white animate-pulse" />
                  <div className="h-28 rounded-xl border border-[#E6E8EC] bg-white animate-pulse" />
                </div>
              </div>
            ) : error && !data ? (
              <div className="rounded-xl border border-red-200 bg-white p-8 text-center">
                <p className="text-sm font-semibold text-[#B91C1C]">{error}</p>
                <button
                  type="button"
                  onClick={loadDashboard}
                  className="mt-4 inline-flex h-10 items-center gap-2 rounded-lg bg-[#D9531E] px-4 text-xs font-semibold text-white"
                >
                  <RefreshCw className="h-4 w-4" />
                  <span>Retry</span>
                </button>
              </div>
            ) : data ? (
              <>
                {/* EXACT REQUIRED EXPIRY BANNER */}
                {isExpired && (
                  <div
                    role="alert"
                    className="flex items-start gap-3 rounded-xl border border-red-300 bg-red-50 px-5 py-4 text-sm text-[#B91C1C]"
                  >
                    <ShieldAlert className="h-5 w-5 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-bold">Subscription Expired</p>
                      <p className="mt-0.5">
                        Your subscription has expired. Please contact the administrator to renew
                        your subscription.
                      </p>
                    </div>
                  </div>
                )}

                {!isExpired && data.subscription.isExpiringSoon && (
                  <div className="flex items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 px-5 py-3.5 text-sm text-[#B45309]">
                    <AlertTriangle className="h-5 w-5 shrink-0" />
                    <span>
                      Your subscription expires in{' '}
                      <strong>{data.subscription.daysRemaining} day(s)</strong>. Contact the
                      administrator early to avoid any display interruption.
                    </span>
                  </div>
                )}

                {/* ============ OVERVIEW TAB ============ */}
                {tab === 'overview' && (
                  <div className="space-y-6">
                    {/* Hero Card */}
                    <div className="relative overflow-hidden rounded-2xl border border-[#E6E8EC] bg-[#090D16] text-white">
                      {data.profile.backgroundImageUrl && (
                        <>
                          <img
                            src={data.profile.backgroundImageUrl}
                            alt={data.restaurant.name}
                            referrerPolicy="no-referrer"
                            className="absolute inset-0 h-full w-full object-cover opacity-35"
                          />
                          <div className="absolute inset-0 bg-gradient-to-r from-[#090D16]/90 via-[#090D16]/75 to-[#090D16]/50" />
                        </>
                      )}
                      <div className="relative p-6 sm:p-8 flex flex-wrap items-center justify-between gap-4">
                        <div className="max-w-2xl">
                          <p className="font-mono text-xs uppercase tracking-widest text-[#FDBA74]">
                            {data.restaurant.restaurantId}
                          </p>
                          <h1 className="mt-1 font-display text-2xl sm:text-3xl font-bold">
                            {data.restaurant.name}
                          </h1>
                          <p className="mt-2 text-sm text-white/80">
                            {data.profile.tagline ||
                              'Manage your live menu categories, dishes, pricing, and digital display screen.'}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2.5">
                          <button
                            type="button"
                            onClick={() => setTab('menu')}
                            className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#D9531E] px-4 text-xs font-semibold text-white hover:bg-[#B84214]"
                          >
                            <UtensilsCrossed className="h-4 w-4" />
                            <span>Edit Menu</span>
                          </button>
                          <a
                            href={data.displayUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex h-10 items-center gap-2 rounded-lg border border-white/25 bg-white/10 px-4 text-xs font-semibold text-white backdrop-blur-sm hover:bg-white/20"
                          >
                            <ExternalLink className="h-4 w-4" />
                            <span>Open Display</span>
                          </a>
                        </div>
                      </div>
                    </div>

                    {/* KPI Cards */}
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                      <div className="rounded-xl border border-[#E6E8EC] bg-white p-5">
                        <p className="text-xs font-medium text-[#5F6B7A]">Categories</p>
                        <p className="mt-2 font-display text-3xl font-bold text-[#111827] tabular-nums">
                          {data.stats.totalCategories}
                        </p>
                      </div>
                      <div className="rounded-xl border border-[#E6E8EC] bg-white p-5">
                        <p className="text-xs font-medium text-[#5F6B7A]">Menu Items</p>
                        <p className="mt-2 font-display text-3xl font-bold text-[#111827] tabular-nums">
                          {data.stats.totalItems}
                        </p>
                      </div>
                      <div className="rounded-xl border border-[#E6E8EC] bg-white p-5">
                        <p className="text-xs font-medium text-[#5F6B7A]">Visible Dishes</p>
                        <p className="mt-2 font-display text-3xl font-bold text-[#15803D] tabular-nums">
                          {data.stats.enabledItems}
                        </p>
                      </div>
                      <div className="rounded-xl border border-[#E6E8EC] bg-white p-5">
                        <p className="text-xs font-medium text-[#5F6B7A]">Digital Display</p>
                        <div className="mt-3">
                          <StatusText
                            status={data.displayAvailable ? 'ACTIVE' : 'INACTIVE'}
                            activeLabel="Live & Public"
                            inactiveLabel={isExpired ? 'Subscription Expired' : 'Paused'}
                          />
                        </div>
                        {data.subscription.latestPlan && (
                          <p className="mt-1.5 font-mono text-[11px] text-[#5F6B7A] tabular-nums">
                            Ends {formatDateOnly(data.subscription.latestPlan.expiryDate)}
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Quick Actions */}
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                      <button
                        type="button"
                        onClick={() => setTab('menu')}
                        className="rounded-xl border border-[#E6E8EC] bg-white p-5 text-left hover:border-[#D9531E]/50 transition-colors"
                      >
                        <UtensilsCrossed className="h-5 w-5 text-[#D9531E]" />
                        <h3 className="mt-3 font-display text-sm font-bold text-[#111827]">
                          Manage Categories & Items
                        </h3>
                        <p className="mt-1 text-xs text-[#5F6B7A]">
                          Add dishes, upload photos, update prices, or hide sold-out items.
                        </p>
                      </button>

                      <button
                        type="button"
                        onClick={() => setTab('profile')}
                        className="rounded-xl border border-[#E6E8EC] bg-white p-5 text-left hover:border-[#D9531E]/50 transition-colors"
                      >
                        <ImagePlus className="h-5 w-5 text-[#D9531E]" />
                        <h3 className="mt-3 font-display text-sm font-bold text-[#111827]">
                          Update Backdrop & Details
                        </h3>
                        <p className="mt-1 text-xs text-[#5F6B7A]">
                          Change your restaurant name, tagline, theme, and display background image.
                        </p>
                      </button>

                      <button
                        type="button"
                        onClick={() => setTab('subscription')}
                        className="rounded-xl border border-[#E6E8EC] bg-white p-5 text-left hover:border-[#D9531E]/50 transition-colors"
                      >
                        <CreditCard className="h-5 w-5 text-[#D9531E]" />
                        <h3 className="mt-3 font-display text-sm font-bold text-[#111827]">
                          View Subscription Status
                        </h3>
                        <p className="mt-1 text-xs text-[#5F6B7A]">
                          Check plan expiry dates, renewal history, and payment status.
                        </p>
                      </button>
                    </div>
                  </div>
                )}

                {/* ============ MENU & ITEMS TAB ============ */}
                {tab === 'menu' && (
                  <DynamicMenuEditor
                    client={customerApiClient}
                    mode="customer"
                    restaurantId={data.restaurant.restaurantId}
                    initialSection="items"
                    onDataChanged={loadDashboard}
                  />
                )}

                {/* ============ RESTAURANT & BACKDROP TAB ============ */}
                {tab === 'profile' && (
                  <DynamicMenuEditor
                    client={customerApiClient}
                    mode="customer"
                    restaurantId={data.restaurant.restaurantId}
                    initialSection="profile"
                    hideSectionTabs
                    onDataChanged={loadDashboard}
                  />
                )}

                {/* ============ SUBSCRIPTION TAB ============ */}
                {tab === 'subscription' && (
                  <div className="space-y-5">
                    <div className="rounded-xl border border-[#E6E8EC] bg-white p-6">
                      <div className="flex flex-wrap items-start justify-between gap-4">
                        <div>
                          <h2 className="font-display text-lg font-bold text-[#111827]">
                            Current Subscription Plan
                          </h2>
                          <p className="mt-1 text-xs text-[#5F6B7A]">
                            Contact your MenuCast administrator to extend or renew your plan.
                          </p>
                        </div>
                        <StatusText
                          status={
                            data.subscription.effectiveStatus === 'ACTIVE'
                              ? 'ACTIVE'
                              : data.subscription.effectiveStatus === 'PENDING'
                                ? 'PENDING'
                                : 'INACTIVE'
                          }
                          activeLabel="Active"
                          inactiveLabel={
                            isExpired ? 'Subscription Expired' : 'Paused'
                          }
                        />
                      </div>

                      {data.subscription.latestPlan ? (
                        <dl className="mt-5 grid grid-cols-1 gap-4 border-t border-[#E6E8EC] pt-5 sm:grid-cols-4 text-sm">
                          <div>
                            <dt className="text-xs text-[#5F6B7A]">Duration</dt>
                            <dd className="mt-1 font-semibold text-[#111827]">
                              {data.subscription.latestPlan.durationMonths} Month
                              {data.subscription.latestPlan.durationMonths > 1 ? 's' : ''}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-xs text-[#5F6B7A]">Start Date</dt>
                            <dd className="mt-1 font-mono text-xs font-semibold text-[#111827]">
                              {formatDateOnly(data.subscription.latestPlan.startDate)}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-xs text-[#5F6B7A]">Expiry Date</dt>
                            <dd
                              className={`mt-1 font-mono text-xs font-semibold ${
                                isExpired ? 'text-[#B91C1C]' : 'text-[#111827]'
                              }`}
                            >
                              {formatDateOnly(data.subscription.latestPlan.expiryDate)}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-xs text-[#5F6B7A]">Payment</dt>
                            <dd className="mt-1 font-semibold text-[#111827]">
                              {formatMoney(
                                data.subscription.latestPlan.amount,
                                data.subscription.latestPlan.currency,
                              )}{' '}
                              · {data.subscription.latestPlan.paymentStatus}
                            </dd>
                          </div>
                        </dl>
                      ) : (
                        <p className="mt-4 text-sm text-[#5F6B7A]">
                          No timed billing plan is currently recorded. Display access is managed
                          directly by your administrator.
                        </p>
                      )}
                    </div>

                    {data.subscriptionHistory.length > 0 && (
                      <div className="rounded-xl border border-[#E6E8EC] bg-white overflow-hidden">
                        <div className="border-b border-[#E6E8EC] px-6 py-4">
                          <h3 className="font-display text-base font-bold text-[#111827]">
                            Subscription History
                          </h3>
                        </div>
                        <div className="divide-y divide-[#E6E8EC]">
                          {data.subscriptionHistory.map((plan) => (
                            <div
                              key={plan.id}
                              className="flex flex-wrap items-center justify-between gap-3 px-6 py-3.5 text-xs"
                            >
                              <div>
                                <p className="font-semibold text-[#111827]">
                                  {plan.durationMonths} Month{plan.durationMonths > 1 ? 's' : ''} ·{' '}
                                  {plan.action}
                                </p>
                                <p className="mt-0.5 font-mono text-[#5F6B7A] tabular-nums">
                                  {formatDateOnly(plan.startDate)} →{' '}
                                  {formatDateOnly(plan.expiryDate)}
                                </p>
                              </div>
                              <div className="text-right">
                                <p className="font-mono font-semibold text-[#111827]">
                                  {formatMoney(plan.amount, plan.currency)} · {plan.paymentStatus}
                                </p>
                                <div className="mt-1 flex justify-end">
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
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* ============ ACCOUNT SECURITY TAB ============ */}
                {tab === 'security' && (
                  <div className="max-w-lg rounded-xl border border-[#E6E8EC] bg-white p-6 space-y-5">
                    <div>
                      <h2 className="font-display text-base font-bold text-[#111827]">
                        Change Password
                      </h2>
                      <p className="mt-1 text-xs text-[#5F6B7A]">
                        Keep your restaurant owner account secure with a strong password.
                      </p>
                    </div>

                    {pwNotice && (
                      <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-[#15803D]">
                        <CheckCircle2 className="h-4 w-4 shrink-0" />
                        <span>{pwNotice}</span>
                      </div>
                    )}
                    {pwError && (
                      <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-[#B91C1C]">
                        {pwError}
                      </div>
                    )}

                    <form onSubmit={handleChangePassword} className="space-y-4">
                      <div>
                        <label className="block text-xs font-semibold text-[#111827]">
                          Current Password
                        </label>
                        <input
                          type={showPw ? 'text' : 'password'}
                          required
                          value={currentPassword}
                          onChange={(e) => setCurrentPassword(e.target.value)}
                          className="mt-1.5 h-10 w-full rounded-lg border border-[#E6E8EC] px-3 text-sm focus:border-[#D9531E] focus:outline-none"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-[#111827]">
                          New Password
                        </label>
                        <div className="relative mt-1.5">
                          <input
                            type={showPw ? 'text' : 'password'}
                            required
                            value={newPassword}
                            onChange={(e) => setNewPassword(e.target.value)}
                            placeholder="Min 8 chars, upper/lower/number"
                            className="h-10 w-full rounded-lg border border-[#E6E8EC] px-3 pr-10 text-sm focus:border-[#D9531E] focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => setShowPw((p) => !p)}
                            className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-[#5F6B7A]"
                            aria-label={showPw ? 'Hide passwords' : 'Show passwords'}
                          >
                            {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                          </button>
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-[#111827]">
                          Confirm New Password
                        </label>
                        <input
                          type={showPw ? 'text' : 'password'}
                          required
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          className="mt-1.5 h-10 w-full rounded-lg border border-[#E6E8EC] px-3 text-sm focus:border-[#D9531E] focus:outline-none"
                        />
                      </div>

                      <button
                        type="submit"
                        disabled={pwBusy}
                        className="h-10 rounded-lg bg-[#D9531E] px-5 text-xs font-semibold text-white hover:bg-[#B84214] disabled:opacity-60"
                      >
                        {pwBusy ? 'Updating...' : 'Update Password'}
                      </button>
                    </form>
                  </div>
                )}
              </>
            ) : null}
          </div>
        </main>
      </div>
    </div>
  );
}
