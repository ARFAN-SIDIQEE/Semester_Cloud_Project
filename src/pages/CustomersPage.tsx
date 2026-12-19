import {
  CheckCircle2,
  Eye,
  EyeOff,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  UserCheck,
  UserX,
  Users,
  X,
} from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ConfirmModal } from '../components/ConfirmModal';
import { StatusText } from '../components/StatusText';
import { apiClient, extractApiErrorMessage } from '../services/apiClient';
import type { ApiSuccessEnvelope, CustomerUser, Restaurant } from '../types/api';
import { formatTimestamp, validateEmail, validateStrongPassword } from '../validators/clientValidators';

export function CustomersPage() {
  const [customers, setCustomers] = useState<CustomerUser[]>([]);
  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'DISABLED'>('ALL');
  const [restaurantFilter, setRestaurantFilter] = useState<string>('ALL');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<CustomerUser | null>(null);
  const [form, setForm] = useState({
    name: '',
    email: '',
    password: '',
    restaurantId: '',
    status: 'ACTIVE' as 'ACTIVE' | 'DISABLED',
  });
  const [showPassword, setShowPassword] = useState(false);
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<CustomerUser | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const showNotice = useCallback((msg: string) => {
    setNotice(msg);
    setError(null);
    window.setTimeout(() => {
      setNotice((prev) => (prev === msg ? null : prev));
    }, 3500);
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [custRes, restRes] = await Promise.all([
        apiClient.get<ApiSuccessEnvelope<{ customers: CustomerUser[] }>>('/admin/customers', {
          params: {
            search: search.trim() || undefined,
            status: statusFilter,
            restaurantId: restaurantFilter !== 'ALL' ? restaurantFilter : undefined,
          },
        }),
        apiClient.get<ApiSuccessEnvelope<{ items: Restaurant[] }>>('/restaurants', {
          params: { page: 1, limit: 100 },
        }),
      ]);
      setCustomers(custRes.data.data.customers);
      setRestaurants(restRes.data.data.items);
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Failed to load customer accounts.'));
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, restaurantFilter]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const openCreateModal = () => {
    setEditing(null);
    setShowPassword(false);
    setForm({
      name: '',
      email: '',
      password: '',
      restaurantId: restaurants[0]?.restaurantId || '',
      status: 'ACTIVE',
    });
    setModalOpen(true);
  };

  const openEditModal = (customer: CustomerUser) => {
    setEditing(customer);
    setShowPassword(false);
    setForm({
      name: customer.name,
      email: customer.email,
      password: '',
      restaurantId: customer.restaurantId,
      status: customer.status,
    });
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (form.name.trim().length < 2) {
      setError('Customer name must be at least 2 characters.');
      return;
    }
    const emailErr = validateEmail(form.email);
    if (emailErr) {
      setError(emailErr);
      return;
    }
    if (!form.restaurantId) {
      setError('Assign a restaurant to this customer account.');
      return;
    }
    if (!editing || form.password.trim()) {
      const passErr = validateStrongPassword(form.password);
      if (passErr) {
        setError(passErr);
        return;
      }
    }

    setSaving(true);
    try {
      if (editing) {
        const payload: Record<string, string> = {
          name: form.name.trim(),
          email: form.email.trim(),
          restaurantId: form.restaurantId,
          status: form.status,
        };
        if (form.password.trim()) {
          payload.password = form.password;
        }
        await apiClient.patch(`/admin/customers/${encodeURIComponent(editing.id)}`, payload);
        showNotice(`Updated customer account ${form.email.trim()}.`);
      } else {
        await apiClient.post('/admin/customers', {
          name: form.name.trim(),
          email: form.email.trim(),
          password: form.password,
          restaurantId: form.restaurantId,
          status: form.status,
        });
        showNotice(`Created customer login for ${form.email.trim()}.`);
      }
      setModalOpen(false);
      await loadData();
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Failed to save customer account.'));
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async (customer: CustomerUser) => {
    const nextStatus = customer.status === 'ACTIVE' ? 'DISABLED' : 'ACTIVE';
    setBusyId(customer.id);
    setError(null);
    try {
      await apiClient.patch(`/admin/customers/${encodeURIComponent(customer.id)}/status`, {
        status: nextStatus,
      });
      showNotice(
        nextStatus === 'ACTIVE'
          ? `Enabled login for ${customer.email}.`
          : `Disabled login for ${customer.email}.`,
      );
      await loadData();
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Failed to update customer status.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setBusyId(deleteTarget.id);
    setError(null);
    try {
      await apiClient.delete(`/admin/customers/${encodeURIComponent(deleteTarget.id)}`);
      const email = deleteTarget.email;
      setDeleteTarget(null);
      showNotice(`Deleted customer account ${email}.`);
      await loadData();
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Failed to delete customer account.'));
    } finally {
      setBusyId(null);
    }
  };

  const activeCount = customers.filter((c) => c.status === 'ACTIVE').length;
  const disabledCount = customers.length - activeCount;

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

      {/* Summary & Primary Action */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs text-[#5F6B7A] tabular-nums">
          <span>{customers.length} Customer Accounts</span>
          <span aria-hidden="true">·</span>
          <span>{activeCount} Active</span>
          <span aria-hidden="true">·</span>
          <span>{disabledCount} Disabled</span>
          <span aria-hidden="true">·</span>
          <Link to="/customer/login" target="_blank" className="font-semibold text-[#D9531E] hover:underline">
            Open Customer Login (/customer/login)
          </Link>
        </div>

        <div className="flex flex-wrap items-center gap-2">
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
            onClick={openCreateModal}
            disabled={restaurants.length === 0}
            className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#D9531E] px-4 text-xs font-semibold text-white hover:bg-[#B84214] disabled:opacity-50"
          >
            <Plus className="h-4 w-4" />
            <span>Create Customer Account</span>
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
              placeholder="Search name, email, or restaurant..."
              className="h-10 w-full rounded-lg border border-[#E6E8EC] bg-[#F5F6F8] pl-9 pr-3 text-sm text-[#111827] placeholder:text-[#5F6B7A] focus:border-[#D9531E] focus:bg-white focus:outline-none"
            />
          </div>

          <select
            value={restaurantFilter}
            onChange={(e) => setRestaurantFilter(e.target.value)}
            aria-label="Filter by restaurant"
            className="h-10 rounded-lg border border-[#E6E8EC] bg-[#F5F6F8] px-3 text-sm text-[#111827] focus:border-[#D9531E] focus:bg-white focus:outline-none"
          >
            <option value="ALL">All Restaurants</option>
            {restaurants.map((r) => (
              <option key={r.restaurantId} value={r.restaurantId}>
                {r.name} ({r.restaurantId})
              </option>
            ))}
          </select>

          <div className="inline-flex items-center rounded-lg bg-[#F5F6F8] p-1 border border-[#E6E8EC]">
            {(['ALL', 'ACTIVE', 'DISABLED'] as const).map((tab) => (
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
                {tab === 'ALL' ? 'All' : tab === 'ACTIVE' ? 'Active' : 'Disabled'}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Table */}
      <div className="rounded-xl border border-[#E6E8EC] bg-white overflow-hidden">
        {loading ? (
          <div className="p-6 space-y-3">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-12 w-full rounded-lg bg-[#F5F6F8] animate-pulse" />
            ))}
          </div>
        ) : customers.length === 0 ? (
          <div className="p-12 text-center">
            <Users className="mx-auto h-9 w-9 text-[#5F6B7A]" />
            <p className="mt-3 font-display text-base font-bold text-[#111827]">
              No customer accounts yet
            </p>
            <p className="mx-auto mt-1 max-w-md text-sm text-[#5F6B7A]">
              Give restaurant owners their own isolated login to manage menu categories, dishes,
              prices, and background imagery.
            </p>
            {restaurants.length > 0 ? (
              <button
                type="button"
                onClick={openCreateModal}
                className="mt-5 inline-flex h-10 items-center gap-2 rounded-lg bg-[#D9531E] px-4 text-sm font-semibold text-white hover:bg-[#B84214]"
              >
                <Plus className="h-4 w-4" />
                <span>Create First Customer</span>
              </button>
            ) : (
              <Link
                to="/admin/restaurants"
                className="mt-5 inline-flex h-10 items-center rounded-lg bg-[#D9531E] px-4 text-sm font-semibold text-white hover:bg-[#B84214]"
              >
                Register a Restaurant First
              </Link>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[#E6E8EC] bg-[#F5F6F8]/70 text-xs font-medium text-[#5F6B7A]">
                  <th className="px-6 py-3">Customer Owner</th>
                  <th className="px-4 py-3">Assigned Restaurant</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Last Login</th>
                  <th className="px-6 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6E8EC]">
                {customers.map((customer) => (
                  <tr key={customer.id} className="hover:bg-[#F5F6F8]/70 transition-colors">
                    <td className="px-6 py-3.5">
                      <p className="font-semibold text-[#111827]">{customer.name}</p>
                      <p className="text-xs text-[#5F6B7A]">{customer.email}</p>
                    </td>
                    <td className="px-4 py-3.5">
                      <p className="font-medium text-[#111827]">
                        {customer.restaurantName || customer.restaurantId}
                      </p>
                      <p className="font-mono text-[11px] text-[#5F6B7A]">
                        {customer.restaurantId}
                      </p>
                    </td>
                    <td className="px-4 py-3.5">
                      <StatusText
                        status={customer.status === 'ACTIVE' ? 'ACTIVE' : 'INACTIVE'}
                        activeLabel="Active"
                        inactiveLabel="Disabled"
                      />
                    </td>
                    <td className="px-4 py-3.5 font-mono text-xs text-[#5F6B7A] tabular-nums whitespace-nowrap">
                      {customer.lastLoginAt ? formatTimestamp(customer.lastLoginAt) : 'Never'}
                    </td>
                    <td className="px-6 py-3.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={busyId === customer.id}
                          onClick={() => handleToggleStatus(customer)}
                          className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 text-xs font-semibold transition-colors disabled:opacity-50 ${
                            customer.status === 'ACTIVE'
                              ? 'border-amber-200 bg-white text-[#B45309] hover:bg-amber-50'
                              : 'border-emerald-200 bg-white text-[#15803D] hover:bg-emerald-50'
                          }`}
                        >
                          {customer.status === 'ACTIVE' ? (
                            <>
                              <UserX className="h-3.5 w-3.5" />
                              <span>Disable</span>
                            </>
                          ) : (
                            <>
                              <UserCheck className="h-3.5 w-3.5" />
                              <span>Enable</span>
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditModal(customer)}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#E6E8EC] bg-white text-[#5F6B7A] hover:bg-[#F5F6F8] hover:text-[#111827]"
                          title="Edit customer"
                          aria-label={`Edit ${customer.email}`}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(customer)}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-red-200 bg-white text-[#B91C1C] hover:bg-red-50"
                          title="Delete customer"
                          aria-label={`Delete ${customer.email}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Create / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#111827]/50 p-4 backdrop-blur-[2px]">
          <form
            onSubmit={handleSubmit}
            className="w-full max-w-md rounded-2xl border border-[#E6E8EC] bg-white p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-[#111827]">
                {editing ? 'Edit Customer Account' : 'Create Customer Account'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1.5 text-[#5F6B7A] hover:bg-[#F5F6F8]"
                aria-label="Close modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#111827]">Owner Name</label>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                placeholder="e.g. Ayesha Khan"
                className="mt-1.5 h-10 w-full rounded-lg border border-[#E6E8EC] px-3 text-sm focus:border-[#D9531E] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#111827]">Login Email</label>
              <input
                type="email"
                required
                value={form.email}
                onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                placeholder="owner@restaurant.com"
                className="mt-1.5 h-10 w-full rounded-lg border border-[#E6E8EC] px-3 text-sm focus:border-[#D9531E] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#111827]">
                {editing ? 'Reset Password (leave blank to keep current)' : 'Password'}
              </label>
              <div className="relative mt-1.5">
                <input
                  type={showPassword ? 'text' : 'password'}
                  required={!editing}
                  value={form.password}
                  onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
                  placeholder="Min 8 chars, upper/lower/number"
                  className="h-10 w-full rounded-lg border border-[#E6E8EC] px-3 pr-10 text-sm focus:border-[#D9531E] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-[#5F6B7A] hover:text-[#111827]"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#111827]">
                Assigned Restaurant
              </label>
              <select
                required
                value={form.restaurantId}
                onChange={(e) => setForm((f) => ({ ...f, restaurantId: e.target.value }))}
                className="mt-1.5 h-10 w-full rounded-lg border border-[#E6E8EC] bg-white px-3 text-sm focus:border-[#D9531E] focus:outline-none"
              >
                {restaurants.map((r) => (
                  <option key={r.restaurantId} value={r.restaurantId}>
                    {r.name} ({r.restaurantId})
                  </option>
                ))}
              </select>
              <p className="mt-1 text-[11px] text-[#5F6B7A]">
                Customer accounts are strictly locked to this restaurant only.
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#111827]">Account Status</label>
              <select
                value={form.status}
                onChange={(e) =>
                  setForm((f) => ({ ...f, status: e.target.value as 'ACTIVE' | 'DISABLED' }))
                }
                className="mt-1.5 h-10 w-full rounded-lg border border-[#E6E8EC] bg-white px-3 text-sm focus:border-[#D9531E] focus:outline-none"
              >
                <option value="ACTIVE">Active (can sign in)</option>
                <option value="DISABLED">Disabled (access blocked)</option>
              </select>
            </div>

            <div className="flex justify-end gap-2.5 border-t border-[#E6E8EC] pt-4">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="h-10 rounded-lg border border-[#E6E8EC] px-4 text-xs font-semibold text-[#111827] hover:bg-[#F5F6F8]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="h-10 rounded-lg bg-[#D9531E] px-5 text-xs font-semibold text-white hover:bg-[#B84214] disabled:opacity-60"
              >
                {saving ? 'Saving...' : editing ? 'Save Changes' : 'Create Account'}
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title={`Delete account for ${deleteTarget?.name}?`}
        description={`Removing ${deleteTarget?.email} revokes their Customer Portal access immediately. Their assigned restaurant (${deleteTarget?.restaurantId}) and menu data will NOT be deleted.`}
        confirmLabel="Delete Account"
        variant="danger"
        busy={Boolean(busyId && deleteTarget && busyId === deleteTarget.id)}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
