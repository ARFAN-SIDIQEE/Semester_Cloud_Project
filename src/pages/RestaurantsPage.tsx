import {
  CheckCircle2,
  Edit2,
  ExternalLink,
  Eye,
  FileImage,
  Plus,
  QrCode,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ConfirmModal } from '../components/ConfirmModal';
import { StatusText } from '../components/StatusText';
import { apiClient, extractApiErrorMessage } from '../services/apiClient';
import type {
  ApiSuccessEnvelope,
  MenuItem,
  Restaurant,
  RestaurantStatus,
  SubscriptionStatus,
} from '../types/api';
import { formatTimestamp, validateRestaurantForm } from '../validators/clientValidators';

interface RestaurantFormState {
  name: string;
  contactPerson: string;
  email: string;
  phone: string;
  address: string;
  status: RestaurantStatus;
  subscriptionStatus: SubscriptionStatus;
}

const INITIAL_FORM: RestaurantFormState = {
  name: '',
  contactPerson: '',
  email: '',
  phone: '',
  address: '',
  status: 'ACTIVE',
  subscriptionStatus: 'ACTIVE',
};

export function RestaurantsPage() {
  const [searchParams] = useSearchParams();
  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState(() => searchParams.get('q') || '');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ALL');
  const [subFilter, setSubFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ALL');

  useEffect(() => {
    const q = searchParams.get('q');
    if (q !== null) {
      setSearch(q);
    }
  }, [searchParams]);

  const [modalMode, setModalMode] = useState<'create' | 'edit' | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<RestaurantFormState>(INITIAL_FORM);
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [detailRestaurant, setDetailRestaurant] = useState<Restaurant | null>(null);
  const [detailMenu, setDetailMenu] = useState<MenuItem | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const [notice, setNotice] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Restaurant | null>(null);
  const [deleting, setDeleting] = useState(false);

  const showNotice = useCallback((msg: string) => {
    setNotice(msg);
    setError(null);
    window.setTimeout(() => {
      setNotice((prev) => (prev === msg ? null : prev));
    }, 3500);
  }, []);

  const fetchRestaurants = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.get<
        ApiSuccessEnvelope<{ items: Restaurant[]; total: number }>
      >('/restaurants', {
        params: {
          search: search.trim() || undefined,
          status: statusFilter,
          subscriptionStatus: subFilter,
          limit: 50,
        },
      });
      setRestaurants(res.data.data.items);
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Failed to fetch restaurants.'));
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, subFilter]);

  useEffect(() => {
    fetchRestaurants();
  }, [fetchRestaurants]);

  const openCreateModal = () => {
    setModalMode('create');
    setEditingId(null);
    setForm(INITIAL_FORM);
    setFormErrors({});
    setSubmitError(null);
  };

  const openEditModal = (r: Restaurant) => {
    setModalMode('edit');
    setEditingId(r.restaurantId);
    setForm({
      name: r.name,
      contactPerson: r.contactPerson,
      email: r.email,
      phone: r.phone,
      address: r.address,
      status: r.status,
      subscriptionStatus: r.subscriptionStatus,
    });
    setFormErrors({});
    setSubmitError(null);
  };

  const openDetails = async (restaurantId: string) => {
    setDetailLoading(true);
    try {
      const res = await apiClient.get<
        ApiSuccessEnvelope<{ restaurant: Restaurant; activeMenu: MenuItem | null }>
      >(`/restaurants/${restaurantId}`);
      setDetailRestaurant(res.data.data.restaurant);
      setDetailMenu(res.data.data.activeMenu);
    } catch {
      setDetailRestaurant(null);
    } finally {
      setDetailLoading(false);
    }
  };

  const handleSaveForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);
    const errors = validateRestaurantForm(form);
    setFormErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setSubmitting(true);
    try {
      if (modalMode === 'create') {
        await apiClient.post('/restaurants', {
          name: form.name.trim(),
          contactPerson: form.contactPerson.trim(),
          email: form.email.trim(),
          phone: form.phone.trim(),
          address: form.address.trim(),
          status: form.status,
          subscriptionStatus: form.subscriptionStatus,
        });
        showNotice(`Created restaurant "${form.name.trim()}".`);
      } else if (modalMode === 'edit' && editingId) {
        await apiClient.patch(`/restaurants/${editingId}`, {
          name: form.name.trim(),
          contactPerson: form.contactPerson.trim(),
          email: form.email.trim(),
          phone: form.phone.trim(),
          address: form.address.trim(),
          status: form.status,
          subscriptionStatus: form.subscriptionStatus,
        });
        showNotice(`Updated restaurant "${form.name.trim()}" (${editingId}).`);
      }
      setModalMode(null);
      await fetchRestaurants();
    } catch (err) {
      setSubmitError(extractApiErrorMessage(err, 'Failed to save restaurant.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleStatus = async (r: Restaurant) => {
    const nextStatus: RestaurantStatus = r.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    try {
      await apiClient.patch(`/restaurants/${r.restaurantId}/status`, { status: nextStatus });
      showNotice(
        `${r.name} (${r.restaurantId}) set to ${nextStatus === 'ACTIVE' ? 'Active' : 'Inactive'}.`,
      );
      await fetchRestaurants();
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Failed to update restaurant status.'));
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setError(null);
    try {
      await apiClient.delete(`/restaurants/${encodeURIComponent(deleteTarget.restaurantId)}`);
      const removedName = deleteTarget.name;
      const removedId = deleteTarget.restaurantId;
      if (detailRestaurant?.restaurantId === removedId) {
        setDetailRestaurant(null);
        setDetailMenu(null);
      }
      setDeleteTarget(null);
      showNotice(`Deleted restaurant "${removedName}" (${removedId}).`);
      await fetchRestaurants();
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Failed to delete restaurant.'));
    } finally {
      setDeleting(false);
    }
  };

  const activeCount = restaurants.filter((r) => r.status === 'ACTIVE').length;
  const subCount = restaurants.filter((r) => r.subscriptionStatus === 'ACTIVE').length;
  const withMenuCount = restaurants.filter((r) => r.currentMenuVersion > 0).length;

  return (
    <div className="space-y-5">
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
      {/* Unboxed Summary Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs text-[#5F6B7A] tabular-nums">
          <span>{restaurants.length} Showing</span>
          <span aria-hidden="true">·</span>
          <span>{activeCount} Active</span>
          <span aria-hidden="true">·</span>
          <span>{subCount} Subscribed</span>
          <span aria-hidden="true">·</span>
          <span>{withMenuCount} With Menu Board</span>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#D9531E] px-4 text-sm font-semibold text-white hover:bg-[#B84214] transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          <span>Add Restaurant</span>
        </button>
      </div>

      {/* Filter Toolbar */}
      <div className="flex flex-col gap-3 rounded-xl border border-[#E6E8EC] bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-1 flex-wrap items-center gap-3">
          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5F6B7A]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search ID, name, or email..."
              className="h-10 w-full rounded-lg border border-[#E6E8EC] bg-[#F5F6F8] pl-9 pr-3 text-sm text-[#111827] placeholder:text-[#5F6B7A] focus:border-[#D9531E] focus:bg-white focus:outline-none transition-colors"
            />
          </div>

          <div className="inline-flex items-center rounded-lg bg-[#F5F6F8] p-1 border border-[#E6E8EC]">
            {(['ALL', 'ACTIVE', 'INACTIVE'] as const).map((tab) => (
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
                {tab === 'ALL' ? 'All' : tab === 'ACTIVE' ? 'Active' : 'Inactive'}
              </button>
            ))}
          </div>

          <select
            value={subFilter}
            onChange={(e) => setSubFilter(e.target.value as 'ALL' | 'ACTIVE' | 'INACTIVE')}
            aria-label="Filter by subscription status"
            className="h-10 rounded-lg border border-[#E6E8EC] bg-white px-3 text-xs font-medium text-[#111827] focus:border-[#D9531E] focus:outline-none"
          >
            <option value="ALL">All Subscriptions</option>
            <option value="ACTIVE">Subscribed Only</option>
            <option value="INACTIVE">Paused Only</option>
          </select>
        </div>
      </div>

      {error && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-[#B91C1C]">
          <span>{error}</span>
          <button
            type="button"
            onClick={fetchRestaurants}
            className="h-8 rounded-lg border border-red-200 bg-white px-3 text-xs font-semibold text-[#B91C1C] hover:bg-red-50 transition-colors"
          >
            Try Again
          </button>
        </div>
      )}

      {/* Directory Table */}
      <div className="rounded-xl border border-[#E6E8EC] bg-white overflow-hidden">
        {loading ? (
          <div className="p-6 space-y-3">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-12 w-full rounded-lg bg-[#F5F6F8] animate-pulse" />
            ))}
          </div>
        ) : error ? (
          <div className="p-12 text-center">
            <p className="font-display text-base font-semibold text-[#111827]">
              Unable to load restaurants
            </p>
            <p className="mt-1 text-sm text-[#5F6B7A]">
              Please check your connection and retry loading the directory.
            </p>
            <button
              type="button"
              onClick={fetchRestaurants}
              className="mt-5 inline-flex h-10 items-center gap-2 rounded-lg bg-[#D9531E] px-4 text-sm font-semibold text-white hover:bg-[#B84214]"
            >
              <span>Retry</span>
            </button>
          </div>
        ) : restaurants.length === 0 ? (
          <div className="p-12 text-center">
            <p className="font-display text-base font-semibold text-[#111827]">
              No restaurants found
            </p>
            <p className="mt-1 text-sm text-[#5F6B7A]">
              Add your first location to automatically assign its sequential ID (e.g. REST001).
            </p>
            <button
              type="button"
              onClick={openCreateModal}
              className="mt-5 inline-flex h-10 items-center gap-2 rounded-lg bg-[#D9531E] px-4 text-sm font-semibold text-white hover:bg-[#B84214]"
            >
              <Plus className="h-4 w-4" />
              <span>Add Restaurant</span>
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[#E6E8EC] bg-[#F5F6F8]/70 text-xs font-medium text-[#5F6B7A]">
                  <th className="px-6 py-3">ID</th>
                  <th className="px-4 py-3">Location & Contact</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Subscription</th>
                  <th className="px-4 py-3 text-right">Menu Board</th>
                  <th className="px-6 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6E8EC]">
                {restaurants.map((r) => (
                  <tr key={r.restaurantId} className="hover:bg-[#F5F6F8]/70 transition-colors">
                    <td className="px-6 py-3.5 font-mono text-xs font-semibold text-[#111827] whitespace-nowrap">
                      {r.restaurantId}
                    </td>
                    <td className="px-4 py-3.5 min-w-[220px]">
                      <p className="font-semibold text-[#111827]">{r.name}</p>
                      <p className="mt-0.5 text-xs text-[#5F6B7A]">
                        {r.contactPerson} · {r.email} · {r.phone}
                      </p>
                    </td>
                    <td className="px-4 py-3.5">
                      <StatusText status={r.status} />
                    </td>
                    <td className="px-4 py-3.5">
                      <StatusText
                        status={r.subscriptionStatus}
                        activeLabel="Subscribed"
                        inactiveLabel="Paused"
                      />
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono text-xs text-[#111827] tabular-nums whitespace-nowrap">
                      {r.currentMenuVersion > 0 ? `v${r.currentMenuVersion}` : '—'}
                    </td>
                    <td className="px-6 py-3.5">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => openDetails(r.restaurantId)}
                          className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E6E8EC] text-[#5F6B7A] hover:bg-[#F5F6F8] hover:text-[#111827]"
                          title="View Details"
                          aria-label={`View details for ${r.name}`}
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditModal(r)}
                          className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E6E8EC] text-[#5F6B7A] hover:bg-[#F5F6F8] hover:text-[#111827]"
                          title="Edit Restaurant"
                          aria-label={`Edit ${r.name}`}
                        >
                          <Edit2 className="h-3.5 w-3.5" />
                        </button>
                        <Link
                          to={`/admin/menus?restaurantId=${encodeURIComponent(r.restaurantId)}`}
                          className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E6E8EC] text-[#5F6B7A] hover:bg-[#F5F6F8] hover:text-[#111827]"
                          title="Manage Menu Board"
                          aria-label={`Manage menu board for ${r.name}`}
                        >
                          <FileImage className="h-3.5 w-3.5" />
                        </Link>
                        <Link
                          to={`/admin/qr-codes?restaurantId=${encodeURIComponent(r.restaurantId)}`}
                          className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E6E8EC] text-[#5F6B7A] hover:bg-[#F5F6F8] hover:text-[#111827]"
                          title="QR Code"
                          aria-label={`Open QR code for ${r.name}`}
                        >
                          <QrCode className="h-3.5 w-3.5" />
                        </Link>
                        <a
                          href={`/display/${r.restaurantId}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E6E8EC] text-[#5F6B7A] hover:bg-[#F5F6F8] hover:text-[#111827]"
                          title="Open Customer Display"
                          aria-label={`Open customer display for ${r.name}`}
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                        <button
                          type="button"
                          onClick={() => handleToggleStatus(r)}
                          className="ml-1 h-8 rounded-lg border border-[#E6E8EC] bg-white px-3 text-xs font-medium text-[#111827] hover:bg-[#F5F6F8] whitespace-nowrap"
                        >
                          {r.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(r)}
                          className="flex h-8 w-8 items-center justify-center rounded-lg border border-red-200 bg-white text-[#B91C1C] hover:bg-red-50"
                          title="Delete Restaurant"
                          aria-label={`Delete ${r.name}`}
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
      {modalMode && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#111827]/45 backdrop-blur-[2px] p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg rounded-xl border border-[#E6E8EC] bg-white p-6 shadow-xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between border-b border-[#E6E8EC] pb-4">
              <div>
                <h3 className="font-display text-lg font-bold text-[#111827]">
                  {modalMode === 'create'
                    ? 'Register New Restaurant'
                    : `Edit Restaurant (${editingId})`}
                </h3>
                <p className="mt-0.5 text-xs text-[#5F6B7A]">
                  {modalMode === 'create'
                    ? 'A sequential identifier (e.g. REST001) is assigned automatically.'
                    : 'Update location contact and profile details.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalMode(null)}
                className="rounded-lg p-1.5 text-[#5F6B7A] hover:bg-[#F5F6F8] hover:text-[#111827]"
                aria-label="Close modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {submitError && (
              <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-[#B91C1C]">
                {submitError}
              </div>
            )}

            <form onSubmit={handleSaveForm} className="mt-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#111827]">
                  Restaurant Name
                </label>
                <input
                  type="text"
                  value={form.name}
                  onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                  placeholder="Harbor Kitchen"
                  className="mt-1.5 h-10 w-full rounded-lg border border-[#E6E8EC] px-3 text-sm focus:border-[#D9531E] focus:outline-none"
                />
                {formErrors.name && (
                  <p className="mt-1 text-xs text-[#B91C1C]">{formErrors.name}</p>
                )}
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-[#111827]">
                    Contact Person
                  </label>
                  <input
                    type="text"
                    value={form.contactPerson}
                    onChange={(e) => setForm((f) => ({ ...f, contactPerson: e.target.value }))}
                    placeholder="Alex Rivera"
                    className="mt-1.5 h-10 w-full rounded-lg border border-[#E6E8EC] px-3 text-sm focus:border-[#D9531E] focus:outline-none"
                  />
                  {formErrors.contactPerson && (
                    <p className="mt-1 text-xs text-[#B91C1C]">{formErrors.contactPerson}</p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#111827]">Phone Number</label>
                  <input
                    type="text"
                    value={form.phone}
                    onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
                    placeholder="+1 555 234 5678"
                    className="mt-1.5 h-10 w-full rounded-lg border border-[#E6E8EC] px-3 text-sm focus:border-[#D9531E] focus:outline-none"
                  />
                  {formErrors.phone && (
                    <p className="mt-1 text-xs text-[#B91C1C]">{formErrors.phone}</p>
                  )}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#111827]">Email Address</label>
                <input
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                  placeholder="manager@harborkitchen.com"
                  className="mt-1.5 h-10 w-full rounded-lg border border-[#E6E8EC] px-3 text-sm focus:border-[#D9531E] focus:outline-none"
                />
                {formErrors.email && (
                  <p className="mt-1 text-xs text-[#B91C1C]">{formErrors.email}</p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#111827]">Street Address</label>
                <input
                  type="text"
                  value={form.address}
                  onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))}
                  placeholder="120 Market Street, Suite 400"
                  className="mt-1.5 h-10 w-full rounded-lg border border-[#E6E8EC] px-3 text-sm focus:border-[#D9531E] focus:outline-none"
                />
                {formErrors.address && (
                  <p className="mt-1 text-xs text-[#B91C1C]">{formErrors.address}</p>
                )}
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-[#111827]">
                    {modalMode === 'create' ? 'Initial Status' : 'Operating Status'}
                  </label>
                  <select
                    value={form.status}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, status: e.target.value as RestaurantStatus }))
                    }
                    className="mt-1.5 h-10 w-full rounded-lg border border-[#E6E8EC] bg-white px-3 text-sm focus:border-[#D9531E] focus:outline-none"
                  >
                    <option value="ACTIVE">Active</option>
                    <option value="INACTIVE">Inactive</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#111827]">
                    {modalMode === 'create' ? 'Initial Subscription' : 'Subscription Access'}
                  </label>
                  <select
                    value={form.subscriptionStatus}
                    onChange={(e) =>
                      setForm((f) => ({
                        ...f,
                        subscriptionStatus: e.target.value as SubscriptionStatus,
                      }))
                    }
                    className="mt-1.5 h-10 w-full rounded-lg border border-[#E6E8EC] bg-white px-3 text-sm focus:border-[#D9531E] focus:outline-none"
                  >
                    <option value="ACTIVE">Active</option>
                    <option value="INACTIVE">Inactive</option>
                  </select>
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 border-t border-[#E6E8EC] pt-4">
                <button
                  type="button"
                  onClick={() => setModalMode(null)}
                  className="h-10 rounded-lg border border-[#E6E8EC] bg-white px-4 text-sm font-medium text-[#111827] hover:bg-[#F5F6F8]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="h-10 rounded-lg bg-[#D9531E] px-5 text-sm font-semibold text-white hover:bg-[#B84214] disabled:opacity-60"
                >
                  {submitting
                    ? 'Saving...'
                    : modalMode === 'create'
                      ? 'Create Restaurant'
                      : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Details Modal */}
      {(detailRestaurant || detailLoading) && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#111827]/45 backdrop-blur-[2px] p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-xl rounded-xl border border-[#E6E8EC] bg-white p-6 shadow-xl max-h-[90vh] overflow-y-auto">
            {detailLoading || !detailRestaurant ? (
              <div className="py-10 text-center text-sm text-[#5F6B7A]">Loading details...</div>
            ) : (
              <>
                <div className="flex items-start justify-between border-b border-[#E6E8EC] pb-4">
                  <div>
                    <p className="font-mono text-xs font-semibold text-[#5F6B7A]">
                      {detailRestaurant.restaurantId}
                    </p>
                    <h3 className="mt-0.5 font-display text-xl font-bold text-[#111827]">
                      {detailRestaurant.name}
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDetailRestaurant(null)}
                    className="rounded-lg p-1.5 text-[#5F6B7A] hover:bg-[#F5F6F8] hover:text-[#111827]"
                    aria-label="Close details"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <dl className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 text-sm">
                  <div>
                    <dt className="text-xs text-[#5F6B7A]">Contact Person</dt>
                    <dd className="mt-0.5 font-medium text-[#111827]">
                      {detailRestaurant.contactPerson}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[#5F6B7A]">Email</dt>
                    <dd className="mt-0.5 font-medium text-[#111827]">{detailRestaurant.email}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[#5F6B7A]">Phone</dt>
                    <dd className="mt-0.5 font-mono text-xs text-[#111827] tabular-nums">
                      {detailRestaurant.phone}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[#5F6B7A]">Display URL</dt>
                    <dd className="mt-0.5 font-mono text-xs text-[#111827]">
                      /display/{detailRestaurant.restaurantId}
                    </dd>
                  </div>
                  <div className="sm:col-span-2">
                    <dt className="text-xs text-[#5F6B7A]">Address</dt>
                    <dd className="mt-0.5 text-[#111827]">{detailRestaurant.address}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[#5F6B7A]">Created</dt>
                    <dd className="mt-0.5 font-mono text-xs text-[#5F6B7A] tabular-nums">
                      {formatTimestamp(detailRestaurant.createdAt)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[#5F6B7A]">Last Menu Update</dt>
                    <dd className="mt-0.5 font-mono text-xs text-[#5F6B7A] tabular-nums">
                      {formatTimestamp(detailRestaurant.lastMenuUpdatedAt)}
                    </dd>
                  </div>
                </dl>

                {detailMenu && (
                  <div className="mt-6 border-t border-[#E6E8EC] pt-5">
                    <p className="text-xs font-medium text-[#5F6B7A]">
                      Active Menu Board (v{detailMenu.version})
                    </p>
                    <div className="mt-2 overflow-hidden rounded-lg border border-[#E6E8EC] bg-[#111827]">
                      <img
                        src={detailMenu.imageUrl}
                        alt={`${detailRestaurant.name} menu`}
                        referrerPolicy="no-referrer"
                        className="max-h-56 w-full object-contain"
                      />
                    </div>
                  </div>
                )}

                <div className="mt-6 flex flex-wrap items-center gap-2 border-t border-[#E6E8EC] pt-4">
                  <Link
                    to={`/admin/menus?restaurantId=${encodeURIComponent(detailRestaurant.restaurantId)}`}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#D9531E] px-3.5 text-xs font-semibold text-white hover:bg-[#B84214]"
                  >
                    <FileImage className="h-3.5 w-3.5" />
                    <span>Menu Boards</span>
                  </Link>
                  <Link
                    to={`/admin/qr-codes?restaurantId=${encodeURIComponent(detailRestaurant.restaurantId)}`}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#E6E8EC] px-3.5 text-xs font-semibold text-[#111827] hover:bg-[#F5F6F8]"
                  >
                    <QrCode className="h-3.5 w-3.5" />
                    <span>QR Code</span>
                  </Link>
                  <button
                    type="button"
                    onClick={() => {
                      const target = detailRestaurant;
                      setDetailRestaurant(null);
                      openEditModal(target);
                    }}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#E6E8EC] px-3.5 text-xs font-semibold text-[#111827] hover:bg-[#F5F6F8]"
                  >
                    <Edit2 className="h-3.5 w-3.5" />
                    <span>Edit</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(detailRestaurant)}
                    className="ml-auto inline-flex h-9 items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3.5 text-xs font-semibold text-[#B91C1C] hover:bg-red-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Delete</span>
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title={`Delete "${deleteTarget?.name}" (${deleteTarget?.restaurantId})?`}
        description="This permanently removes the restaurant along with its menu boards, dynamic categories and items, assigned customer logins, and subscription records. This action cannot be undone."
        confirmLabel="Delete Restaurant"
        variant="danger"
        busy={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
