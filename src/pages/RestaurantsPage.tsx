import { Edit2, ExternalLink, Eye, FileImage, Plus, Search, X } from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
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
      } else if (modalMode === 'edit' && editingId) {
        await apiClient.patch(`/restaurants/${editingId}`, {
          name: form.name.trim(),
          contactPerson: form.contactPerson.trim(),
          email: form.email.trim(),
          phone: form.phone.trim(),
          address: form.address.trim(),
        });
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
      await fetchRestaurants();
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Failed to update restaurant status.'));
    }
  };

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="flex flex-col gap-3 rounded-2xl border border-[#EFEFEF] bg-white p-4 shadow-[0_2px_10px_rgba(17,24,39,0.03)] sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-1 flex-wrap items-center gap-3">
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6F767E]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search ID, name, or email..."
              className="w-full rounded-xl border border-[#EFEFEF] bg-[#F8F9FA] py-2 pl-9 pr-3 text-sm text-[#1A1D1F] focus:border-[#E56B4E] focus:bg-white focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-1 rounded-full bg-[#F8F9FA] p-1 border border-[#EFEFEF]">
            {(['ALL', 'ACTIVE', 'INACTIVE'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setStatusFilter(tab)}
                className={`rounded-full px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  statusFilter === tab
                    ? 'bg-[#E56B4E] text-white'
                    : 'text-[#6F767E] hover:text-[#1A1D1F]'
                }`}
              >
                {tab === 'ALL' ? 'All Status' : tab === 'ACTIVE' ? 'Active' : 'Inactive'}
              </button>
            ))}
          </div>

          <select
            value={subFilter}
            onChange={(e) => setSubFilter(e.target.value as 'ALL' | 'ACTIVE' | 'INACTIVE')}
            aria-label="Filter by subscription status"
            className="rounded-xl border border-[#EFEFEF] bg-white px-3 py-2 text-xs font-medium text-[#1A1D1F] focus:border-[#E56B4E] focus:outline-none"
          >
            <option value="ALL">All Subscriptions</option>
            <option value="ACTIVE">Subscribed Only</option>
            <option value="INACTIVE">Unsubscribed Only</option>
          </select>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#E56B4E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#D45B3E] transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          <span>Add Restaurant</span>
        </button>
      </div>

      {error && (
        <div className="rounded-2xl border border-[#FCE8E6] bg-[#FCE8E6]/60 px-4 py-3 text-sm text-[#D93025]">
          {error}
        </div>
      )}

      {/* Restaurants Table */}
      <div className="rounded-2xl border border-[#EFEFEF] bg-white shadow-[0_2px_10px_rgba(17,24,39,0.03)] overflow-hidden">
        {loading ? (
          <div className="p-6 space-y-3">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-12 w-full rounded bg-slate-100 animate-pulse" />
            ))}
          </div>
        ) : restaurants.length === 0 ? (
          <div className="p-12 text-center">
            <p className="text-sm font-semibold text-slate-800">No restaurants found</p>
            <p className="mt-1 text-xs text-slate-500">
              Add your first restaurant to automatically generate its sequential identifier (e.g.
              REST001).
            </p>
            <button
              type="button"
              onClick={openCreateModal}
              className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-[#E56B4E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#D45B3E]"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add Restaurant</span>
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="px-5 py-3">Restaurant ID</th>
                  <th className="px-4 py-3">Restaurant & Contact</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Subscription</th>
                  <th className="px-4 py-3">Menu Version</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {restaurants.map((r) => (
                  <tr key={r.restaurantId} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3.5 font-mono text-xs font-semibold text-slate-900">
                      {r.restaurantId}
                    </td>
                    <td className="px-4 py-3.5">
                      <p className="font-medium text-slate-900">{r.name}</p>
                      <p className="text-xs text-slate-500">
                        {r.contactPerson} · {r.email} · {r.phone}
                      </p>
                    </td>
                    <td className="px-4 py-3.5">
                      <StatusText status={r.status} />
                    </td>
                    <td className="px-4 py-3.5">
                      <StatusText status={r.subscriptionStatus} />
                    </td>
                    <td className="px-4 py-3.5 font-mono text-xs text-slate-700 tabular-nums">
                      {r.currentMenuVersion > 0 ? `v${r.currentMenuVersion}` : 'No menu'}
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => openDetails(r.restaurantId)}
                          className="rounded-md border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                          title="View Details"
                          aria-label={`View details for ${r.name}`}
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditModal(r)}
                          className="rounded-md border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                          title="Edit Restaurant"
                          aria-label={`Edit ${r.name}`}
                        >
                          <Edit2 className="h-3.5 w-3.5" />
                        </button>
                        <Link
                          to={`/admin/menus?restaurantId=${r.restaurantId}`}
                          className="rounded-md border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                          title="Manage Menu"
                          aria-label={`Manage menu for ${r.name}`}
                        >
                          <FileImage className="h-3.5 w-3.5" />
                        </Link>
                        <a
                          href={`/display/${r.restaurantId}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="rounded-md border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                          title="Open Customer Display"
                          aria-label={`Open customer display for ${r.name}`}
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                        <button
                          type="button"
                          onClick={() => handleToggleStatus(r)}
                          className="rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap"
                        >
                          {r.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}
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
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 backdrop-blur-[2px] p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-6 shadow-lg max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-200 pb-4">
              <div>
                <h3 className="font-display text-lg font-semibold text-slate-900">
                  {modalMode === 'create'
                    ? 'Register New Restaurant'
                    : `Edit Restaurant (${editingId})`}
                </h3>
                <p className="text-xs text-slate-500">
                  {modalMode === 'create'
                    ? 'A unique sequential ID (e.g. REST001) will be assigned automatically.'
                    : 'Update restaurant profile information.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalMode(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                aria-label="Close modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {submitError && (
              <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
                {submitError}
              </div>
            )}

            <form onSubmit={handleSaveForm} className="mt-5 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700">Restaurant Name</label>
                <input
                  type="text"
                  value={form.name}
                  onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                  placeholder="ABC Restaurant"
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
                />
                {formErrors.name && <p className="mt-1 text-xs text-red-600">{formErrors.name}</p>}
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700">Contact Person</label>
                  <input
                    type="text"
                    value={form.contactPerson}
                    onChange={(e) => setForm((f) => ({ ...f, contactPerson: e.target.value }))}
                    placeholder="Alex Rivera"
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
                  />
                  {formErrors.contactPerson && (
                    <p className="mt-1 text-xs text-red-600">{formErrors.contactPerson}</p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700">Phone Number</label>
                  <input
                    type="text"
                    value={form.phone}
                    onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
                    placeholder="+1 555 234 5678"
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
                  />
                  {formErrors.phone && (
                    <p className="mt-1 text-xs text-red-600">{formErrors.phone}</p>
                  )}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">Email Address</label>
                <input
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                  placeholder="manager@abcrestaurant.com"
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
                />
                {formErrors.email && (
                  <p className="mt-1 text-xs text-red-600">{formErrors.email}</p>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">Address</label>
                <input
                  type="text"
                  value={form.address}
                  onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))}
                  placeholder="120 Market Street, Suite 400"
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
                />
                {formErrors.address && (
                  <p className="mt-1 text-xs text-red-600">{formErrors.address}</p>
                )}
              </div>

              {modalMode === 'create' && (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      Initial Status
                    </label>
                    <select
                      value={form.status}
                      onChange={(e) =>
                        setForm((f) => ({ ...f, status: e.target.value as RestaurantStatus }))
                      }
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
                    >
                      <option value="ACTIVE">Active</option>
                      <option value="INACTIVE">Inactive</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      Initial Subscription
                    </label>
                    <select
                      value={form.subscriptionStatus}
                      onChange={(e) =>
                        setForm((f) => ({
                          ...f,
                          subscriptionStatus: e.target.value as SubscriptionStatus,
                        }))
                      }
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
                    >
                      <option value="ACTIVE">Active</option>
                      <option value="INACTIVE">Inactive</option>
                    </select>
                  </div>
                </div>
              )}

              <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setModalMode(null)}
                  className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-xl bg-[#E56B4E] px-4 py-2 text-sm font-semibold text-white hover:bg-[#D45B3E] disabled:opacity-60"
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

      {/* View Restaurant Details Modal */}
      {(detailRestaurant || detailLoading) && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 backdrop-blur-[2px] p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-xl rounded-xl border border-slate-200 bg-white p-6 shadow-lg max-h-[90vh] overflow-y-auto">
            {detailLoading || !detailRestaurant ? (
              <div className="py-10 text-center text-sm text-slate-500">Loading details...</div>
            ) : (
              <>
                <div className="flex items-start justify-between border-b border-slate-200 pb-4">
                  <div>
                    <p className="font-mono text-xs font-semibold text-slate-500">
                      {detailRestaurant.restaurantId}
                    </p>
                    <h3 className="mt-0.5 font-display text-lg font-bold text-slate-900">
                      {detailRestaurant.name}
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDetailRestaurant(null)}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                    aria-label="Close details"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <dl className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 text-sm">
                  <div>
                    <dt className="text-xs text-slate-500">Contact Person</dt>
                    <dd className="mt-0.5 font-medium text-slate-900">
                      {detailRestaurant.contactPerson}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500">Email</dt>
                    <dd className="mt-0.5 font-medium text-slate-900">{detailRestaurant.email}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500">Phone</dt>
                    <dd className="mt-0.5 font-mono text-xs text-slate-900">
                      {detailRestaurant.phone}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500">Dedicated Display URL</dt>
                    <dd className="mt-0.5 font-mono text-xs text-slate-900">
                      /display/{detailRestaurant.restaurantId}
                    </dd>
                  </div>
                  <div className="sm:col-span-2">
                    <dt className="text-xs text-slate-500">Address</dt>
                    <dd className="mt-0.5 text-slate-900">{detailRestaurant.address}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500">Created Date</dt>
                    <dd className="mt-0.5 font-mono text-xs text-slate-700">
                      {formatTimestamp(detailRestaurant.createdAt)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500">Last Menu Update</dt>
                    <dd className="mt-0.5 font-mono text-xs text-slate-700">
                      {formatTimestamp(detailRestaurant.lastMenuUpdatedAt)}
                    </dd>
                  </div>
                </dl>

                {detailMenu && (
                  <div className="mt-6 border-t border-slate-200 pt-5">
                    <p className="text-xs font-medium text-slate-500">
                      Active Menu (v{detailMenu.version})
                    </p>
                    <div className="mt-2 overflow-hidden rounded-lg border border-slate-200 bg-slate-950">
                      <img
                        src={detailMenu.imageUrl}
                        alt={`${detailRestaurant.name} menu`}
                        referrerPolicy="no-referrer"
                        className="max-h-56 w-full object-contain"
                      />
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
