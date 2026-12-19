import { CheckCircle2, KeyRound, LogOut, RotateCcw, Save } from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ConfirmModal } from '../components/ConfirmModal';
import { StatusText } from '../components/StatusText';
import { useAuth } from '../hooks/useAuth';
import { apiClient, extractApiErrorMessage } from '../services/apiClient';
import type { ApiSuccessEnvelope, SystemSettingsPayload } from '../types/api';
import { formatTimestamp, validateStrongPassword } from '../validators/clientValidators';

const POLLING_PRESETS = [
  { label: '3s', value: 3000 },
  { label: '5s', value: 5000 },
  { label: '10s', value: 10000 },
  { label: '30s', value: 30000 },
];

export function SettingsPage() {
  const { admin, logout } = useAuth();
  const navigate = useNavigate();

  const [payload, setPayload] = useState<SystemSettingsPayload | null>(null);
  const [pollingMs, setPollingMs] = useState<number>(5000);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [resetModalOpen, setResetModalOpen] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [pwSaving, setPwSaving] = useState(false);
  const [pwMessage, setPwMessage] = useState<string | null>(null);
  const [pwError, setPwError] = useState<string | null>(null);

  const loadSettings = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.get<ApiSuccessEnvelope<SystemSettingsPayload>>('/settings');
      setPayload(res.data.data);
      setPollingMs(res.data.data.settings.pollingIntervalMs);
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Failed to load system settings.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  const handleSavePolling = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage(null);
    setError(null);

    if (pollingMs < 3000 || pollingMs > 60000) {
      setError('Polling interval must be between 3,000 ms and 60,000 ms.');
      return;
    }

    setSaving(true);
    try {
      await apiClient.patch('/settings', { pollingIntervalMs: pollingMs });
      setMessage('Display polling interval saved.');
      await loadSettings();
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Failed to update polling interval.'));
    } finally {
      setSaving(false);
    }
  };

  const handleResetDemo = async () => {
    setResetting(true);
    setMessage(null);
    setError(null);
    try {
      await apiClient.post('/settings/reset-demo');
      setResetModalOpen(false);
      setMessage('Demo data cleared. The next restaurant created will be assigned REST001.');
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Failed to reset demonstration state.'));
    } finally {
      setResetting(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwMessage(null);
    setPwError(null);

    if (!currentPassword) {
      setPwError('Current password is required.');
      return;
    }
    const strengthErr = validateStrongPassword(newPassword);
    if (strengthErr) {
      setPwError(strengthErr);
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setPwError('New passwords do not match.');
      return;
    }

    setPwSaving(true);
    try {
      await apiClient.post('/auth/change-password', {
        currentPassword,
        newPassword,
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      setPwMessage('Password updated successfully.');
    } catch (err) {
      setPwError(extractApiErrorMessage(err, 'Failed to update password.'));
    } finally {
      setPwSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-6 h-80 rounded-xl border border-[#E6E8EC] bg-white animate-pulse" />
        <div className="lg:col-span-6 h-80 rounded-xl border border-[#E6E8EC] bg-white animate-pulse" />
      </div>
    );
  }

  const initials = (admin?.name || admin?.email || 'AD')
    .split(/\s+/)
    .filter(Boolean)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Left Column: Profile, Security & Display Polling */}
      <div className="lg:col-span-6 space-y-6">
        <section className="rounded-xl border border-[#E6E8EC] bg-white p-6">
          <div className="flex items-center gap-4 border-b border-[#E6E8EC] pb-5">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#111827] font-display text-base font-bold text-white">
              {initials}
            </div>
            <div className="min-w-0">
              <h3 className="font-display text-base font-bold text-[#111827] truncate">
                {admin?.name || 'Administrator'}
              </h3>
              <p className="truncate text-sm text-[#5F6B7A]">{admin?.email}</p>
            </div>
          </div>

          <dl className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 text-sm">
            <div>
              <dt className="text-xs text-[#5F6B7A]">Access Role</dt>
              <dd className="mt-0.5 font-mono text-xs font-semibold text-[#111827]">
                {admin?.role}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[#5F6B7A]">Last Login</dt>
              <dd className="mt-0.5 font-mono text-xs text-[#111827] tabular-nums">
                {formatTimestamp(admin?.lastLoginAt)}
              </dd>
            </div>
          </dl>

          <div className="mt-5 border-t border-[#E6E8EC] pt-4">
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#E6E8EC] bg-white px-4 text-xs font-semibold text-[#111827] hover:bg-[#F5F6F8] transition-colors"
            >
              <LogOut className="h-3.5 w-3.5 text-[#5F6B7A]" />
              <span>Sign Out</span>
            </button>
          </div>
        </section>

        <section className="rounded-xl border border-[#E6E8EC] bg-white p-6">
          <h3 className="font-display text-base font-bold text-[#111827]">Change Password</h3>
          <p className="mt-1 text-xs text-[#5F6B7A]">
            Updates your bcrypt-hashed administrator password in MongoDB Atlas.
          </p>

          {pwMessage && (
            <div className="mt-4 flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-[#15803D]">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{pwMessage}</span>
            </div>
          )}

          {pwError && (
            <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-[#B91C1C]">
              {pwError}
            </div>
          )}

          <form onSubmit={handleChangePassword} className="mt-4 space-y-4">
            <div>
              <label htmlFor="current-pw" className="block text-xs font-semibold text-[#111827]">
                Current Password
              </label>
              <input
                id="current-pw"
                type="password"
                required
                autoComplete="current-password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="mt-1.5 h-10 w-full rounded-lg border border-[#E6E8EC] px-3 text-sm focus:border-[#D9531E] focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="new-pw" className="block text-xs font-semibold text-[#111827]">
                  New Password
                </label>
                <input
                  id="new-pw"
                  type="password"
                  required
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="mt-1.5 h-10 w-full rounded-lg border border-[#E6E8EC] px-3 text-sm focus:border-[#D9531E] focus:outline-none"
                  placeholder="Min 8 chars, upper/lower/digit"
                />
              </div>
              <div>
                <label htmlFor="confirm-pw" className="block text-xs font-semibold text-[#111827]">
                  Confirm New Password
                </label>
                <input
                  id="confirm-pw"
                  type="password"
                  required
                  autoComplete="new-password"
                  value={confirmNewPassword}
                  onChange={(e) => setConfirmNewPassword(e.target.value)}
                  className="mt-1.5 h-10 w-full rounded-lg border border-[#E6E8EC] px-3 text-sm focus:border-[#D9531E] focus:outline-none"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={pwSaving}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#D9531E] px-4 text-xs font-semibold text-white hover:bg-[#B84214] disabled:opacity-60"
            >
              <KeyRound className="h-3.5 w-3.5" />
              <span>{pwSaving ? 'Updating...' : 'Update Password'}</span>
            </button>
          </form>
        </section>

        <section className="rounded-xl border border-[#E6E8EC] bg-white p-6">
          <h3 className="font-display text-base font-bold text-[#111827]">
            Display Sync Polling Interval
          </h3>
          <p className="mt-1 text-xs text-[#5F6B7A]">
            Set how often customer displays check for updated menu board versions (3,000–60,000 ms).
          </p>

          {message && (
            <div className="mt-4 flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-[#15803D]">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{message}</span>
            </div>
          )}

          {error && (
            <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-[#B91C1C]">
              {error}
            </div>
          )}

          <form onSubmit={handleSavePolling} className="mt-4 space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              {POLLING_PRESETS.map((preset) => (
                <button
                  key={preset.value}
                  type="button"
                  onClick={() => setPollingMs(preset.value)}
                  className={`h-9 rounded-lg border px-3.5 font-mono text-xs font-semibold transition-colors ${
                    pollingMs === preset.value
                      ? 'border-[#D9531E] bg-[#FFF2EC] text-[#D9531E]'
                      : 'border-[#E6E8EC] bg-white text-[#5F6B7A] hover:text-[#111827]'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-3">
              <input
                id="polling-ms"
                type="number"
                min={payload?.system.minPollingIntervalMs ?? 3000}
                max={payload?.system.maxPollingIntervalMs ?? 60000}
                step={500}
                value={pollingMs}
                onChange={(e) => setPollingMs(Number(e.target.value))}
                className="h-10 w-40 rounded-lg border border-[#E6E8EC] px-3 font-mono text-sm tabular-nums focus:border-[#D9531E] focus:outline-none"
              />
              <span className="font-mono text-xs text-[#5F6B7A] tabular-nums">
                ({(pollingMs / 1000).toFixed(1)}s per check)
              </span>
            </div>

            <button
              type="submit"
              disabled={saving}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#D9531E] px-4 text-xs font-semibold text-white hover:bg-[#B84214] disabled:opacity-60"
            >
              <Save className="h-3.5 w-3.5" />
              <span>{saving ? 'Saving...' : 'Save Interval'}</span>
            </button>
          </form>
        </section>
      </div>

      {/* Right Column: Infrastructure & Reset */}
      <div className="lg:col-span-6 space-y-6">
        <section className="rounded-xl border border-[#E6E8EC] bg-white p-6">
          <h3 className="font-display text-base font-bold text-[#111827]">
            Cloud Infrastructure Status
          </h3>
          <p className="mt-1 text-xs text-[#5F6B7A]">
            Live connection health for database, AWS S3 object storage, and API runtime.
          </p>

          {payload && (
            <dl className="mt-5 divide-y divide-[#E6E8EC] text-sm">
              <div className="flex items-center justify-between py-3">
                <dt className="text-xs text-[#5F6B7A]">API Service</dt>
                <dd>
                  <StatusText status="ACTIVE" activeLabel="Healthy" />
                </dd>
              </div>
              <div className="flex items-center justify-between py-3">
                <dt className="text-xs text-[#5F6B7A]">Database</dt>
                <dd className="text-right">
                  <div className="flex items-center justify-end gap-2">
                    <StatusText
                      status={payload.system.database.connected ? 'ACTIVE' : 'INACTIVE'}
                      activeLabel={payload.system.database.driver}
                      inactiveLabel="Unreachable"
                    />
                  </div>
                  <div className="mt-0.5 font-mono text-[11px] text-[#5F6B7A] tabular-nums">
                    {payload.system.database.connected
                      ? `${payload.system.database.databaseName}${
                          payload.system.database.latencyMs !== null
                            ? ` · ${payload.system.database.latencyMs}ms`
                            : ''
                        }`
                      : 'Check MongoDB Atlas Network Access'}
                  </div>
                </dd>
              </div>
              <div className="flex items-center justify-between py-3">
                <dt className="text-xs text-[#5F6B7A]">Object Storage</dt>
                <dd className="text-right">
                  <StatusText
                    status={payload.system.storage.connected ? 'ACTIVE' : 'INACTIVE'}
                    activeLabel={payload.system.storage.provider}
                    inactiveLabel={payload.system.storage.configured ? 'Error' : 'Local Fallback'}
                  />
                  <div className="mt-0.5 font-mono text-[11px] text-[#5F6B7A] tabular-nums">
                    {payload.system.storage.connected
                      ? `${payload.system.storage.bucketName} (${payload.system.storage.region}${
                          payload.system.storage.latencyMs !== null
                            ? ` · ${payload.system.storage.latencyMs}ms`
                            : ''
                        })`
                      : payload.system.storage.error || 'Not configured'}
                  </div>
                </dd>
              </div>
              <div className="flex items-center justify-between py-3">
                <dt className="text-xs text-[#5F6B7A]">JWT Signing Key</dt>
                <dd className="font-mono text-xs text-[#111827]">
                  {payload.system.jwtSecretConfigured ? 'Configured via env' : 'Ephemeral key'}
                </dd>
              </div>
              <div className="flex items-center justify-between py-3">
                <dt className="text-xs text-[#5F6B7A]">Runtime</dt>
                <dd className="font-mono text-xs text-[#111827]">
                  Node.js {payload.system.nodeVersion} · {payload.system.environment}
                </dd>
              </div>
              <div className="flex items-center justify-between py-3">
                <dt className="text-xs text-[#5F6B7A]">Max Upload Size</dt>
                <dd className="font-mono text-xs text-[#111827] tabular-nums">
                  {payload.system.maxMenuFileSizeMb} MB
                </dd>
              </div>
            </dl>
          )}
        </section>

        <section className="rounded-xl border border-[#E6E8EC] bg-white p-6">
          <h3 className="font-display text-base font-bold text-[#111827]">Reset Demo Dataset</h3>
          <p className="mt-1 text-xs leading-relaxed text-[#5F6B7A]">
            Deletes all restaurants, uploaded menu boards, and subscriptions and resets the
            sequential ID counter to <span className="font-mono">REST001</span>. Your administrator
            account remains intact.
          </p>
          <button
            type="button"
            onClick={() => setResetModalOpen(true)}
            className="mt-4 inline-flex h-10 items-center gap-2 rounded-lg border border-red-200 bg-white px-4 text-xs font-semibold text-[#B91C1C] hover:bg-red-50 transition-colors"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Reset Dataset</span>
          </button>
        </section>
      </div>

      <ConfirmModal
        open={resetModalOpen}
        title="Reset Demonstration Dataset?"
        description="This permanently deletes all restaurants, uploaded menu board records, and activity logs, and resets the ID counter to REST001."
        confirmLabel="Reset Dataset"
        variant="danger"
        busy={resetting}
        onConfirm={handleResetDemo}
        onCancel={() => setResetModalOpen(false)}
      />
    </div>
  );
}
