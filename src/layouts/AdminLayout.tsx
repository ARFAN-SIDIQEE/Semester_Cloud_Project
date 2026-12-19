import {
  Bell,
  ChevronDown,
  CreditCard,
  FileImage,
  LayoutDashboard,
  LogOut,
  Menu,
  Monitor,
  PanelLeftClose,
  PanelLeftOpen,
  QrCode,
  Search,
  Settings,
  Store,
  Users,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { NoInternetView, useNetworkStatus } from '../components/NoInternetState';
import { useAuth } from '../hooks/useAuth';
import { apiClient } from '../services/apiClient';
import type { ActivityLog, ApiSuccessEnvelope, DashboardOverview } from '../types/api';
import { formatTimestamp } from '../validators/clientValidators';

const WORKSPACE_NAV_ITEMS = [
  { to: '/admin/overview', label: 'Overview', icon: LayoutDashboard },
  { to: '/admin/restaurants', label: 'Restaurants', icon: Store },
  { to: '/admin/dynamic-menu', label: 'Menu Builder', icon: UtensilsCrossed },
  { to: '/admin/menus', label: 'Menu Boards', icon: FileImage },
  { to: '/admin/displays', label: 'Displays', icon: Monitor },
  { to: '/admin/qr-codes', label: 'QR Codes', icon: QrCode },
];

const OPERATIONS_NAV_ITEMS = [
  { to: '/admin/customers', label: 'Customers', icon: Users },
  { to: '/admin/subscriptions', label: 'Subscriptions', icon: CreditCard },
  { to: '/admin/settings', label: 'Settings', icon: Settings },
];

const ROUTE_META: Record<string, { section: string; title: string; subtitle: string }> = {
  '/admin/overview': {
    section: 'Workspace',
    title: 'Overview',
    subtitle: 'Live platform metrics, restaurant publishing trends, and display readiness',
  },
  '/admin/restaurants': {
    section: 'Workspace',
    title: 'Restaurants',
    subtitle: 'Manage registered locations, sequential IDs, contacts, and live operating status',
  },
  '/admin/dynamic-menu': {
    section: 'Workspace',
    title: 'Dynamic Menu Builder',
    subtitle: 'Manage restaurant backgrounds, categories, menu items, dish images, and live pricing',
  },
  '/admin/menus': {
    section: 'Workspace',
    title: 'Menu Boards',
    subtitle: 'Upload, preview, and version restaurant digital menu boards stored in AWS S3',
  },
  '/admin/displays': {
    section: 'Workspace',
    title: 'Digital Displays',
    subtitle: 'Dedicated full-screen customer display links with real-time version polling',
  },
  '/admin/qr-codes': {
    section: 'Workspace',
    title: 'QR Codes',
    subtitle: 'Generate, customize, and export scannable table and counter QR cards',
  },
  '/admin/customers': {
    section: 'Operations',
    title: 'Customer Accounts',
    subtitle: 'Create and manage isolated restaurant owner logins for the Customer Portal',
  },
  '/admin/subscriptions': {
    section: 'Operations',
    title: 'Subscriptions',
    subtitle: 'Manage 1/3/6/12-month plans, payments, renewals, and automatic expiry enforcement',
  },
  '/admin/settings': {
    section: 'Operations',
    title: 'Settings',
    subtitle: 'Administrator profile, password security, polling rate, and cloud diagnostics',
  },
};

function getInitials(name?: string | null, email?: string | null): string {
  const source = (name || email || 'Admin').trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

function MenuCastMark() {
  return (
    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#D9531E] text-white">
      <svg
        viewBox="0 0 24 24"
        fill="none"
        className="h-4 w-4"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M4 17h16" />
        <path d="M6 17a6 6 0 0 1 12 0" />
        <path d="M8.5 7.5a5 5 0 0 1 7 0" />
        <path d="M12 10.5v.5" />
      </svg>
    </div>
  );
}

const SIDEBAR_STORAGE_KEY = 'menucast.sidebar.collapsed';

export function AdminLayout() {
  const { admin, logout } = useAuth();
  const { isOffline, reconnectTick } = useNetworkStatus();
  const navigate = useNavigate();
  const location = useLocation();

  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(SIDEBAR_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [bellOpen, setBellOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [notifications, setNotifications] = useState<ActivityLog[]>([]);
  const [notifLoading, setNotifLoading] = useState(false);

  const bellRef = useRef<HTMLDivElement | null>(null);
  const profileRef = useRef<HTMLDivElement | null>(null);

  const meta = ROUTE_META[location.pathname] || ROUTE_META['/admin/overview'];

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SIDEBAR_STORAGE_KEY, String(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (bellRef.current && !bellRef.current.contains(event.target as Node)) {
        setBellOpen(false);
      }
      if (profileRef.current && !profileRef.current.contains(event.target as Node)) {
        setProfileOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const loadNotifications = async () => {
    setNotifLoading(true);
    try {
      const res = await apiClient.get<ApiSuccessEnvelope<DashboardOverview>>('/dashboard/overview');
      setNotifications(res.data.data.recentActivities.slice(0, 6));
    } catch {
      setNotifications([]);
    } finally {
      setNotifLoading(false);
    }
  };

  const handleToggleBell = () => {
    const next = !bellOpen;
    setBellOpen(next);
    setProfileOpen(false);
    if (next) {
      loadNotifications();
    }
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = searchQuery.trim();
    if (trimmed) {
      navigate(`/admin/restaurants?q=${encodeURIComponent(trimmed)}`);
    } else {
      navigate('/admin/restaurants');
    }
  };

  const handleLogout = async () => {
    setProfileOpen(false);
    await logout();
    navigate('/login', { replace: true });
  };

  const initials = getInitials(admin?.name, admin?.email);

  const renderNavSection = (
    items: typeof WORKSPACE_NAV_ITEMS,
    label: string,
    isDrawer = false,
  ) => {
    const showLabels = isDrawer || !collapsed;
    return (
      <div className="space-y-1">
        {showLabels && (
          <p className="px-3 pb-1 text-[11px] font-medium text-[#5F6B7A]">{label}</p>
        )}
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              title={!showLabels ? item.label : undefined}
              onClick={() => setMobileOpen(false)}
              className={({ isActive }) =>
                `flex h-10 items-center rounded-lg text-sm transition-colors whitespace-nowrap shrink-0 ${
                  showLabels ? 'gap-3 px-3' : 'justify-center px-0'
                } ${
                  isActive
                    ? 'bg-[#FFF2EC] text-[#D9531E] font-semibold'
                    : 'text-[#5F6B7A] font-medium hover:bg-[#F5F6F8] hover:text-[#111827]'
                }`
              }
            >
              <Icon className="h-[18px] w-[18px] shrink-0" />
              {showLabels && <span>{item.label}</span>}
            </NavLink>
          );
        })}
      </div>
    );
  };

  const renderSidebar = (isDrawer = false) => {
    const showLabels = isDrawer || !collapsed;
    return (
      <div className="flex h-full flex-col border-r border-[#E6E8EC] bg-white">
        {/* Brand Row */}
        <div
          className={`flex h-16 shrink-0 items-center border-b border-[#E6E8EC] ${
            showLabels ? 'justify-between px-4' : 'justify-center px-2'
          }`}
        >
          <Link
            to="/admin/overview"
            onClick={() => setMobileOpen(false)}
            className="flex items-center gap-2.5 min-w-0"
            title="MenuCast"
          >
            <MenuCastMark />
            {showLabels && (
              <span className="font-display text-[17px] font-bold tracking-tight text-[#111827] whitespace-nowrap">
                MenuCast
              </span>
            )}
          </Link>

          {isDrawer ? (
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              className="flex h-9 w-9 items-center justify-center rounded-lg text-[#5F6B7A] hover:bg-[#F5F6F8] hover:text-[#111827]"
              aria-label="Close navigation menu"
            >
              <X className="h-4 w-4" />
            </button>
          ) : showLabels ? (
            <button
              type="button"
              onClick={toggleCollapsed}
              className="hidden lg:flex h-8 w-8 items-center justify-center rounded-lg text-[#5F6B7A] hover:bg-[#F5F6F8] hover:text-[#111827] transition-colors"
              aria-label="Collapse sidebar"
              title="Collapse sidebar"
            >
              <PanelLeftClose className="h-4 w-4" />
            </button>
          ) : null}
        </div>

        {/* Navigation Links */}
        <div className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
          <nav aria-label="Workspace navigation">
            {renderNavSection(WORKSPACE_NAV_ITEMS, 'Workspace', isDrawer)}
          </nav>

          <nav
            className="border-t border-[#E6E8EC] pt-5"
            aria-label="Operations navigation"
          >
            {renderNavSection(OPERATIONS_NAV_ITEMS, 'Operations', isDrawer)}
          </nav>
        </div>

        {/* Footer Collapse Trigger when collapsed + Sign Out */}
        <div className="border-t border-[#E6E8EC] p-3 space-y-1">
          {!isDrawer && !showLabels && (
            <button
              type="button"
              onClick={toggleCollapsed}
              className="flex h-10 w-full items-center justify-center rounded-lg text-[#5F6B7A] hover:bg-[#F5F6F8] hover:text-[#111827] transition-colors"
              aria-label="Expand sidebar"
              title="Expand sidebar"
            >
              <PanelLeftOpen className="h-[18px] w-[18px]" />
            </button>
          )}
          <button
            type="button"
            onClick={handleLogout}
            title={!showLabels ? 'Sign Out' : undefined}
            className={`flex h-10 w-full items-center rounded-lg text-sm font-medium text-[#5F6B7A] hover:bg-[#FEF2F2] hover:text-[#B91C1C] transition-colors whitespace-nowrap ${
              showLabels ? 'gap-3 px-3' : 'justify-center px-0'
            }`}
          >
            <LogOut className="h-[18px] w-[18px] shrink-0" />
            {showLabels && <span>Sign Out</span>}
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-[#F5F6F8] text-[#111827] flex">
      {/* Desktop Collapsible Sidebar */}
      <aside
        className={`hidden lg:block lg:shrink-0 lg:sticky lg:top-0 lg:h-screen transition-[width] duration-200 ease-out ${
          collapsed ? 'lg:w-[72px]' : 'lg:w-[244px]'
        }`}
      >
        {renderSidebar(false)}
      </aside>

      {/* Mobile / Tablet Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-[#111827]/45 backdrop-blur-[1px]"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-50 w-[260px] max-w-[84vw] h-full shadow-2xl">
            {renderSidebar(true)}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex flex-1 flex-col min-w-0">
        {/* Clean Single-Row Top Header */}
        <header className="sticky top-0 z-20 flex h-16 shrink-0 items-center justify-between gap-4 border-b border-[#E6E8EC] bg-white px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#E6E8EC] text-[#5F6B7A] hover:bg-[#F5F6F8] hover:text-[#111827] lg:hidden shrink-0"
              aria-label="Open navigation menu"
            >
              <Menu className="h-4 w-4" />
            </button>

            <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-sm min-w-0">
              <span className="hidden sm:inline text-[#5F6B7A] whitespace-nowrap">
                {meta.section}
              </span>
              <span aria-hidden="true" className="hidden sm:inline text-[#CBD5E1]">
                /
              </span>
              <span className="font-display font-bold text-[#111827] truncate whitespace-nowrap">
                {meta.title}
              </span>
            </nav>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {/* Quick Search */}
            <form onSubmit={handleSearchSubmit} className="hidden md:flex relative items-center">
              <Search className="pointer-events-none absolute left-3 h-4 w-4 text-[#5F6B7A]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search restaurants..."
                aria-label="Search restaurants"
                className="h-10 w-52 xl:w-64 rounded-lg border border-[#E6E8EC] bg-[#F5F6F8] pl-9 pr-3 text-sm text-[#111827] placeholder:text-[#5F6B7A] focus:border-[#D9531E] focus:bg-white focus:outline-none transition-colors"
              />
            </form>

            {/* Notifications */}
            <div className="relative" ref={bellRef}>
              <button
                type="button"
                onClick={handleToggleBell}
                className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#E6E8EC] bg-white text-[#5F6B7A] hover:bg-[#F5F6F8] hover:text-[#111827] transition-colors"
                aria-label="Recent activity notifications"
                aria-expanded={bellOpen}
                title="Activity updates"
              >
                <Bell className="h-4 w-4" />
              </button>

              {bellOpen && (
                <div className="absolute right-0 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-xl border border-[#E6E8EC] bg-white p-4 shadow-xl z-30">
                  <div className="flex items-center justify-between border-b border-[#E6E8EC] pb-2.5">
                    <span className="font-display text-sm font-bold text-[#111827]">
                      Activity Feed
                    </span>
                    <Link
                      to="/admin/overview"
                      onClick={() => setBellOpen(false)}
                      className="text-xs font-semibold text-[#D9531E] hover:underline whitespace-nowrap"
                    >
                      Overview
                    </Link>
                  </div>
                  {notifLoading ? (
                    <div className="py-6 text-center text-xs text-[#5F6B7A]">Loading updates...</div>
                  ) : notifications.length === 0 ? (
                    <div className="py-6 text-center text-xs text-[#5F6B7A]">
                      No recent activity recorded yet.
                    </div>
                  ) : (
                    <ul className="mt-1 divide-y divide-[#E6E8EC] max-h-72 overflow-y-auto">
                      {notifications.map((act) => (
                        <li key={act.id} className="py-2.5">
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
                </div>
              )}
            </div>

            {/* Profile Dropdown */}
            <div className="relative" ref={profileRef}>
              <button
                type="button"
                onClick={() => {
                  setProfileOpen((prev) => !prev);
                  setBellOpen(false);
                }}
                className="flex h-10 items-center gap-2 rounded-lg border border-[#E6E8EC] bg-white px-2.5 hover:bg-[#F5F6F8] transition-colors whitespace-nowrap shrink-0"
                aria-expanded={profileOpen}
              >
                <div className="flex h-7 w-7 items-center justify-center rounded-md bg-[#111827] font-display text-xs font-bold text-white shrink-0">
                  {initials}
                </div>
                <span className="hidden sm:inline max-w-[130px] truncate text-sm font-medium text-[#111827]">
                  {admin?.name || 'Administrator'}
                </span>
                <ChevronDown className="h-3.5 w-3.5 text-[#5F6B7A] shrink-0" />
              </button>

              {profileOpen && (
                <div className="absolute right-0 mt-2 w-60 rounded-xl border border-[#E6E8EC] bg-white p-2 shadow-xl z-30">
                  <div className="border-b border-[#E6E8EC] px-3 py-2.5">
                    <p className="truncate text-sm font-semibold text-[#111827]">
                      {admin?.name || 'Administrator'}
                    </p>
                    <p className="truncate text-xs text-[#5F6B7A]">{admin?.email}</p>
                    <p className="mt-1 font-mono text-[11px] text-[#5F6B7A]">Role: {admin?.role}</p>
                  </div>
                  <div className="pt-1.5 space-y-0.5">
                    <Link
                      to="/admin/settings"
                      onClick={() => setProfileOpen(false)}
                      className="flex h-9 items-center gap-2.5 rounded-lg px-3 text-sm font-medium text-[#111827] hover:bg-[#F5F6F8]"
                    >
                      <Settings className="h-4 w-4 text-[#5F6B7A]" />
                      <span>Profile & Settings</span>
                    </Link>
                    <button
                      type="button"
                      onClick={handleLogout}
                      className="flex h-9 w-full items-center gap-2.5 rounded-lg px-3 text-sm font-medium text-[#B91C1C] hover:bg-[#FEF2F2]"
                    >
                      <LogOut className="h-4 w-4" />
                      <span>Sign Out</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Main Scrollable Viewport */}
        <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-[1360px]">
            <div className="mb-6 flex flex-col gap-1">
              <h1 className="font-display text-2xl font-bold tracking-tight text-[#111827] [text-wrap:balance]">
                {meta.title}
              </h1>
              <p className="text-sm text-[#5F6B7A]">{meta.subtitle}</p>
            </div>
            {isOffline ? <NoInternetView compact /> : <Outlet key={reconnectTick} />}
          </div>
        </main>
      </div>
    </div>
  );
}
