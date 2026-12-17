import { RefreshCw, Search } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ConfirmModal } from '../components/ConfirmModal';
import { StatusText } from '../components/StatusText';
import { apiClient, extractApiErrorMessage } from '../services/apiClient';
import type { ApiSuccessEnvelope, SubscriptionItem } from '../types/api';
import { formatTimestamp } from '../validators/clientValidators';

export function SubscriptionsPage() {
  const [subscriptions, setSubscriptions] = useState<SubscriptionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ALL');
  const [search, setSearch] = useState('');

  const [pendingAction, setPendingAction] = useState<{
    sub: SubscriptionItem;
    action: 'activate' | 'deactivate';
  } | null>(null);
  const [busy, setBusy] = useState(false);

  const loadSubscriptions = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.get<ApiSuccessEnvelope<{ subscriptions: SubscriptionItem[] }>>(
        '/subscriptions',
        {
          params: {
            status: statusFilter,
            search: search.trim() || undefined,
          },
        },
      );
      setSubscriptions(res.data.data.subscriptions);
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Failed to load subscriptions.'));
    } finally {
      setLoading(false);
    }
  }, [statusFilter, search]);

  useEffect(() => {
    loadSubscriptions();
  }, [loadSubscriptions]);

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
      await loadSubscriptions();
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Failed to update subscription status.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 rounded-2xl border border-[#EFEFEF] bg-white p-4 shadow-[0_2px_10px_rgba(17,24,39,0.03)] sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-1 flex-wrap items-center gap-3">
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6F767E]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search restaurant ID or name..."
              className="w-full rounded-xl border border-[#EFEFEF] bg-[#F8F9FA] py-2 pl-9 pr-3 text-sm text-[#1A1D1F] focus:border-[#E56B4E] focus:bg-white focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-1 rounded-full bg-[#F8F9FA] p-1 border border-[#EFEFEF]">
            {(['ALL', 'ACTIVE', 'INACTIVE'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setStatusFilter(tab)}
                className={`rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${
                  statusFilter === tab
                    ? 'bg-[#E56B4E] text-white'
                    : 'text-[#6F767E] hover:text-[#1A1D1F]'
                }`}
              >
                {tab === 'ALL' ? 'All' : tab === 'ACTIVE' ? 'Active' : 'Inactive'}
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={loadSubscriptions}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[#EFEFEF] bg-white px-3.5 py-2 text-xs font-medium text-[#1A1D1F] hover:bg-[#F8F9FA]"
        >
          <RefreshCw className="h-3.5 w-3.5 text-[#6F767E]" />
          <span>Refresh</span>
        </button>
      </div>

      {error && (
        <div className="rounded-2xl border border-[#FCE8E6] bg-[#FCE8E6]/60 px-4 py-3 text-sm text-[#D93025]">
          {error}
        </div>
      )}

      <div className="rounded-2xl border border-[#EFEFEF] bg-white shadow-[0_2px_10px_rgba(17,24,39,0.03)] overflow-hidden">
        {loading ? (
          <div className="p-6 space-y-3">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-12 w-full rounded bg-[#F8F9FA] animate-pulse" />
            ))}
          </div>
        ) : subscriptions.length === 0 ? (
          <div className="p-12 text-center">
            <p className="text-sm font-semibold text-[#1A1D1F]">No subscription records found</p>
            <p className="mt-1 text-xs text-[#6F767E]">
              Subscriptions are provisioned automatically whenever you register a restaurant.
            </p>
            <Link
              to="/admin/restaurants"
              className="mt-4 inline-block rounded-xl bg-[#E56B4E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#D45B3E]"
            >
              Manage Restaurants
            </Link>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="px-5 py-3">Restaurant ID</th>
                  <th className="px-4 py-3">Restaurant Name</th>
                  <th className="px-4 py-3">Subscription Status</th>
                  <th className="px-4 py-3">Last State Change</th>
                  <th className="px-4 py-3">Updated By</th>
                  <th className="px-5 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {subscriptions.map((sub) => (
                  <tr key={sub.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3.5 font-mono text-xs font-semibold text-slate-900">
                      {sub.restaurantId}
                    </td>
                    <td className="px-4 py-3.5 font-medium text-slate-900">
                      {sub.restaurantName}
                    </td>
                    <td className="px-4 py-3.5">
                      <StatusText status={sub.status} />
                    </td>
                    <td className="px-4 py-3.5 font-mono text-xs text-slate-500 tabular-nums whitespace-nowrap">
                      {formatTimestamp(sub.updatedAt)}
                    </td>
                    <td className="px-4 py-3.5 text-xs text-slate-600">{sub.updatedBy}</td>
                    <td className="px-5 py-3.5 text-right">
                      {sub.status === 'ACTIVE' ? (
                        <button
                          type="button"
                          onClick={() => setPendingAction({ sub, action: 'deactivate' })}
                          className="rounded-xl border border-[#FCE8E6] bg-white px-3 py-1.5 text-xs font-semibold text-[#D93025] hover:bg-[#FCE8E6]/60 whitespace-nowrap"
                        >
                          Deactivate
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setPendingAction({ sub, action: 'activate' })}
                          className="rounded-xl bg-[#E56B4E] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#D45B3E] whitespace-nowrap"
                        >
                          Activate
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <ConfirmModal
        open={Boolean(pendingAction)}
        title={
          pendingAction?.action === 'deactivate'
            ? 'Deactivate Restaurant Subscription?'
            : 'Activate Restaurant Subscription?'
        }
        description={
          pendingAction?.action === 'deactivate'
            ? `Deactivating the subscription for ${pendingAction.sub.restaurantName} (${pendingAction.sub.restaurantId}) will immediately block its customer display (/display/${pendingAction.sub.restaurantId}) and prevent new menu uploads.`
            : `Activating the subscription for ${pendingAction?.sub.restaurantName} (${pendingAction?.sub.restaurantId}) will restore its customer display and menu upload access.`
        }
        confirmLabel={pendingAction?.action === 'deactivate' ? 'Deactivate' : 'Activate'}
        variant={pendingAction?.action === 'deactivate' ? 'danger' : 'primary'}
        busy={busy}
        onConfirm={executeToggle}
        onCancel={() => setPendingAction(null)}
      />
    </div>
  );
}
