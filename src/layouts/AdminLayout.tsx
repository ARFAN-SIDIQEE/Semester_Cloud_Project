import {
  Bell,
  ChevronDown,
  CreditCard,
  FileImage,
  LayoutDashboard,
  LogOut,
  Menu,
  Monitor,
  Search,
  Settings,
  Store,
  X,
} from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { apiClient } from '../services/apiClient';
import type { ActivityLog, ApiSuccessEnvelope, DashboardOverview } from '../types/api';
import { formatTimestamp } from '../validators/clientValidators';

const PRIMARY_NAV_ITEMS = [
  { to: '/admin/overview', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/admin/restaurants', label: 'Restaurants', icon: Store },
  { to: '/admin/menus', label: 'Menu Upload', icon: FileImage },
  { to: '/admin/displays', label: 'Displays', icon: Monitor },
  { to: '/admin/subscriptions', label: 'Subscriptions', icon: CreditCard },
];

const ROUTE_TITLES: Record<string, { title: string; subtitle: string }> = {
  '/admin/overview': {
    title: 'Overview',
    subtitle: 'Centralized platform metrics, venue coverage, and live menu publishing activity',
  },
  '/admin/restaurants': {
    title: 'Restaurants',
    subtitle: 'Manage registered venues, sequential IDs, and operational status',
  },
  '/admin/menus': {
    title: 'Menu Management',
    subtitle: 'Upload, preview, and replace restaurant digital menu images',
  },
  '/admin/displays': {
    title: 'Digital Displays',
    subtitle: 'Dedicated full-screen customer display URLs and live availability',
  },
  '/admin/subscriptions': {
    title: 'Subscriptions',
    subtitle: 'Control restaurant subscription status and display access',
  },
  '/admin/settings': {
    title: 'Settings',
    subtitle: 'Administrator profile, display polling interval, and system diagnostics',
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

export function AdminLayout() {
  const { admin, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [bellOpen, setBellOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [notifications, setNotifications] = useState<ActivityLog[]>([]);
  const [notifLoading, setNotifLoading] = useState(false);

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const bellRef = useRef<HTMLDivElement | null>(null);
  const profileRef = useRef<HTMLDivElement | null>(null);

  const meta = ROUTE_TITLES[location.pathname] || {
    title: 'Overview',
    subtitle: 'Multi-restaurant menu administration',
  };

  useEffect(() => {
    if (searchOpen) {
      searchInputRef.current?.focus();
    }
  }, [searchOpen]);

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
      setNotifications(res.data.data.recentActivities.slice(0, 5));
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
    setSearchOpen(false);
  };

  const handleLogout = async () => {
    setProfileOpen(false);
    await logout();
    navigate('/login', { replace: true });
  };

  const initials = getInitials(admin?.name, admin?.email);

  const sidebarContent = (
    <div className="flex h-full flex-col bg-white border-r border-[#EFEFEF]">
      {/* Brand Lockup */}
      <div className="flex h-[72px] items-center justify-between px-5">
        <Link
          to="/admin/overview"
          onClick={() => setMobileOpen(false)}
          className="flex items-center gap-2.5 group"
        >
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#E56B4E] text-white shadow-xs transition-transform group-hover:scale-[1.03]">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              className="h-5 w-5"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M4 17h16" />
              <path d="M6 17a6 6 0 0 1 12 0" />
              <path d="M12 7v4" />
              <circle cx="12" cy="5.5" r="1.5" />
            </svg>
          </div>
          <span className="font-display text-lg font-bold tracking-tight text-[#1A1D1F] whitespace-nowrap">
            Restroq
          </span>
        </Link>

        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="rounded-lg p-1.5 text-[#6F767E] hover:bg-[#F8F9FA] hover:text-[#1A1D1F] lg:hidden"
          aria-label="Close navigation menu"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Primary Vertical Menu */}
      <div className="flex-1 overflow-y-auto px-3.5 py-2 flex flex-col justify-between gap-6">
        <div className="space-y-6">
          <nav className="space-y-1" aria-label="Primary sidebar navigation">
            {PRIMARY_NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  onClick={() => setMobileOpen(false)}
                  className={({ isActive }) =>
                    `flex min-h-[40px] items-center gap-3 rounded-xl px-3.5 py-2 text-[13px] font-medium transition-colors whitespace-nowrap ${
                      isActive
                        ? 'bg-[#FDF1EE] text-[#E56B4E] font-semibold'
                        : 'text-[#6F767E] hover:bg-[#F8F9FA] hover:text-[#1A1D1F]'
                    }`
                  }
                >
                  <Icon className="h-[18px] w-[18px] shrink-0" />
                  <span>{item.label}</span>
                </NavLink>
              );
            })}
          </nav>

          {/* Secondary Utility Links */}
          <nav className="space-y-1 pt-2 border-t border-[#EFEFEF]" aria-label="Utility navigation">
            <NavLink
              to="/admin/settings"
              onClick={() => setMobileOpen(false)}
              className={({ isActive }) =>
                `flex min-h-[40px] items-center gap-3 rounded-xl px-3.5 py-2 text-[13px] font-medium transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-[#FDF1EE] text-[#E56B4E] font-semibold'
                    : 'text-[#6F767E] hover:bg-[#F8F9FA] hover:text-[#1A1D1F]'
                }`
              }
            >
              <Settings className="h-[18px] w-[18px] shrink-0" />
              <span>Settings</span>
            </NavLink>
          </nav>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F8F9FA] text-[#1A1D1F] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block lg:w-[228px] lg:shrink-0 lg:sticky lg:top-0 lg:h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-[#1A1D1F]/40"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-50 w-[240px] max-w-[82vw] h-full">{sidebarContent}</aside>
        </div>
      )}

      {/* Main Workspace Canvas */}
      <div className="flex flex-1 flex-col min-w-0">
        <header className="sticky top-0 z-20 flex h-[72px] items-center justify-between gap-4 border-b border-[#EFEFEF] bg-[#F8F9FA]/95 backdrop-blur px-4 sm:px-7">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-xl border border-[#EFEFEF] bg-white p-2 text-[#6F767E] hover:text-[#1A1D1F] lg:hidden"
              aria-label="Open navigation menu"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <h1 className="truncate font-display text-xl sm:text-2xl font-bold tracking-tight text-[#1A1D1F]">
                {meta.title}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {/* Search Utility */}
            {searchOpen ? (
              <form
                onSubmit={handleSearchSubmit}
                className="flex h-10 items-center rounded-full border border-[#EFEFEF] bg-white px-3.5 shadow-[0_4px_20px_rgba(0,0,0,0.03)]"
              >
                <Search className="h-4 w-4 text-[#6F767E] shrink-0" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Find restaurant..."
                  aria-label="Search restaurants"
                  className="ml-2 w-32 sm:w-48 bg-transparent text-xs text-[#1A1D1F] placeholder:text-[#6F767E] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => {
                    setSearchOpen(false);
                    setSearchQuery('');
                  }}
                  className="ml-1 rounded-full p-1 text-[#6F767E] hover:text-[#1A1D1F]"
                  aria-label="Close search"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </form>
            ) : (
              <button
                type="button"
                onClick={() => setSearchOpen(true)}
                className="flex h-10 w-10 items-center justify-center rounded-full border border-[#EFEFEF] bg-white text-[#1A1D1F] hover:border-[#E56B4E]/40 hover:text-[#E56B4E] transition-colors"
                aria-label="Search restaurants"
                title="Search restaurants"
              >
                <Search className="h-4 w-4" />
              </button>
            )}

            {/* Notification Bell Popover */}
            <div className="relative" ref={bellRef}>
              <button
                type="button"
                onClick={handleToggleBell}
                className="flex h-10 w-10 items-center justify-center rounded-full border border-[#EFEFEF] bg-white text-[#1A1D1F] hover:border-[#E56B4E]/40 hover:text-[#E56B4E] transition-colors"
                aria-label="Recent notifications"
                aria-expanded={bellOpen}
                title="Recent activity notifications"
              >
                <Bell className="h-4 w-4" />
              </button>

              {bellOpen && (
                <div className="absolute right-0 mt-2 w-80 rounded-2xl border border-[#EFEFEF] bg-white p-4 shadow-lg z-30">
                  <div className="flex items-center justify-between border-b border-[#EFEFEF] pb-2.5">
                    <span className="font-display text-xs font-bold text-[#1A1D1F]">
                      Recent Activity
                    </span>
                    <Link
                      to="/admin/overview"
                      onClick={() => setBellOpen(false)}
                      className="text-[11px] font-semibold text-[#E56B4E] hover:underline"
                    >
                      View Overview
                    </Link>
                  </div>
                  {notifLoading ? (
                    <div className="py-6 text-center text-xs text-[#6F767E]">Loading updates...</div>
                  ) : notifications.length === 0 ? (
                    <div className="py-6 text-center text-xs text-[#6F767E]">
                      No recent activity recorded yet.
                    </div>
                  ) : (
                    <ul className="mt-2 divide-y divide-[#EFEFEF]">
                      {notifications.map((act) => (
                        <li key={act.id} className="py-2.5">
                          <p className="text-xs font-medium text-[#1A1D1F] leading-snug">
                            {act.description}
                          </p>
                          <p className="mt-1 font-mono text-[11px] text-[#6F767E] tabular-nums">
                            {act.entityId} · {formatTimestamp(act.createdAt)}
                          </p>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>

            {/* Admin Profile Pill */}
            <div className="relative" ref={profileRef}>
              <button
                type="button"
                onClick={() => {
                  setProfileOpen((prev) => !prev);
                  setBellOpen(false);
                }}
                className="flex h-10 items-center gap-2.5 rounded-full border border-[#EFEFEF] bg-white py-1 pl-1.5 pr-3 hover:border-[#E56B4E]/40 transition-colors"
                aria-expanded={profileOpen}
              >
                <div className="flex h-7 w-7 items-center justify-center rounded-full bg-[#FDF1EE] font-display text-xs font-bold text-[#E56B4E]">
                  {initials}
                </div>
                <div className="hidden sm:block text-left leading-tight">
                  <p className="max-w-[120px] truncate text-xs font-bold text-[#1A1D1F]">
                    {admin?.name || 'Administrator'}
                  </p>
                  <p className="text-[10px] font-medium text-[#6F767E]">Admin</p>
                </div>
                <ChevronDown className="h-3.5 w-3.5 text-[#6F767E]" />
              </button>

              {profileOpen && (
                <div className="absolute right-0 mt-2 w-56 rounded-2xl border border-[#EFEFEF] bg-white p-2 shadow-lg z-30">
                  <div className="border-b border-[#EFEFEF] px-3 py-2">
                    <p className="truncate text-xs font-bold text-[#1A1D1F]">
                      {admin?.name || 'Administrator'}
                    </p>
                    <p className="truncate text-[11px] text-[#6F767E]">{admin?.email}</p>
                  </div>
                  <div className="pt-1.5 space-y-0.5">
                    <Link
                      to="/admin/settings"
                      onClick={() => setProfileOpen(false)}
                      className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-[#1A1D1F] hover:bg-[#F8F9FA]"
                    >
                      <Settings className="h-3.5 w-3.5 text-[#6F767E]" />
                      <span>Account Settings</span>
                    </Link>
                    <button
                      type="button"
                      onClick={handleLogout}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-[#D93025] hover:bg-[#FCE8E6]/60"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      <span>Sign Out</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="flex-1 px-4 py-5 sm:px-7 sm:py-6">
          <div className="mx-auto max-w-[1320px]">
            {location.pathname !== '/admin/overview' && (
              <div className="mb-5">
                <p className="text-sm text-[#6F767E]">{meta.subtitle}</p>
              </div>
            )}
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
