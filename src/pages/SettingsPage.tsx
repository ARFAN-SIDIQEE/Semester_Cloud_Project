import { CheckCircle2, KeyRound, LogOut, RotateCcw, Save } from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ConfirmModal } from '../components/ConfirmModal';
import { StatusText } from '../components/StatusText';
import { useAuth } from '../hooks/useAuth';
import { apiClient, extractApiErrorMessage } from '../services/apiClient';
import type { ApiSuccessEnvelope, SystemSettingsPayload } from '../types/api';
import { formatTimestamp, validateStrongPassword } from '../validators/clientValidators';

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
      setPwMessage('Administrator password updated. Use your new password on future sign-ins.');
    } catch (err) {
      setPwError(extractApiErrorMessage(err, 'Failed to update password.'));
    } finally {
      setPwSaving(false);
    }
  };

  if (loading) {
    return <div className="h-64 rounded-xl border border-slate-200 bg-white animate-pulse" />;
  }

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Administrator Profile & Polling Settings */}
      <div className="lg:col-span-6 space-y-6">
        <section className="rounded-2xl border border-[#EFEFEF] bg-white p-6 shadow-[0_2px_10px_rgba(17,24,39,0.03)]">
          <h3 className="font-display text-base font-semibold text-slate-900">
            Administrator Profile
          </h3>
          <dl className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 text-sm">
            <div>
              <dt className="text-xs text-slate-500">Full Name</dt>
              <dd className="mt-0.5 font-medium text-slate-900">{admin?.name}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Role</dt>
              <dd className="mt-0.5 font-mono text-xs text-slate-900">{admin?.role}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Email Address</dt>
              <dd className="mt-0.5 text-slate-900">{admin?.email}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Last Login</dt>
              <dd className="mt-0.5 font-mono text-xs text-slate-700">
                {formatTimestamp(admin?.lastLoginAt)}
              </dd>
            </div>
          </dl>

          <div className="mt-6 border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Sign Out of Dashboard</span>
            </button>
          </div>
        </section>

        <section className="rounded-2xl border border-[#EFEFEF] bg-white p-6 shadow-[0_2px_10px_rgba(17,24,39,0.03)]">
          <h3 className="font-display text-base font-semibold text-slate-900">
            Update Administrator Password
          </h3>
          <p className="mt-1 text-xs text-slate-500">
            Verify your current password to set a new bcrypt-hashed password in MongoDB. If{' '}
            <span className="font-mono">ADMIN_PASSWORD</span> is configured in Secrets, keep it
            aligned across restarts.
          </p>

          {pwMessage && (
            <div className="mt-4 flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{pwMessage}</span>
            </div>
          )}

          {pwError && (
            <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
              {pwError}
            </div>
          )}

          <form onSubmit={handleChangePassword} className="mt-4 space-y-3.5">
            <div>
              <label htmlFor="current-pw" className="block text-xs font-medium text-slate-700">
                Current Password
              </label>
              <input
                id="current-pw"
                type="password"
                required
                autoComplete="current-password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="new-pw" className="block text-xs font-medium text-slate-700">
                  New Password
                </label>
                <input
                  id="new-pw"
                  type="password"
                  required
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
                  placeholder="Min 8 chars, upper/lower/digit"
                />
              </div>
              <div>
                <label htmlFor="confirm-pw" className="block text-xs font-medium text-slate-700">
                  Confirm New Password
                </label>
                <input
                  id="confirm-pw"
                  type="password"
                  required
                  autoComplete="new-password"
                  value={confirmNewPassword}
                  onChange={(e) => setConfirmNewPassword(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={pwSaving}
              className="inline-flex items-center gap-2 rounded-lg bg-[#E56B4E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#D45B3E] disabled:opacity-60"
            >
              <KeyRound className="h-3.5 w-3.5" />
              <span>{pwSaving ? 'Updating...' : 'Update Password'}</span>
            </button>
          </form>
        </section>

        <section className="rounded-2xl border border-[#EFEFEF] bg-white p-6 shadow-[0_2px_10px_rgba(17,24,39,0.03)]">
          <h3 className="font-display text-base font-semibold text-slate-900">
            Display Polling Configuration
          </h3>
          <p className="mt-1 text-xs text-slate-500">
            Controls how frequently customer-facing displays check for new menu versions (3,000–60,000 ms).
          </p>

          {message && (
            <div className="mt-4 flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{message}</span>
            </div>
          )}

          {error && (
            <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
              {error}
            </div>
          )}

          <form onSubmit={handleSavePolling} className="mt-4 space-y-4">
            <div>
              <label htmlFor="polling-ms" className="block text-xs font-medium text-slate-700">
                Polling Interval (milliseconds)
              </label>
              <div className="mt-1.5 flex items-center gap-3">
                <input
                  id="polling-ms"
                  type="number"
                  min={payload?.system.minPollingIntervalMs ?? 3000}
                  max={payload?.system.maxPollingIntervalMs ?? 60000}
                  step={500}
                  value={pollingMs}
                  onChange={(e) => setPollingMs(Number(e.target.value))}
                  className="w-40 rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
                />
                <span className="text-xs text-slate-500 font-mono">
                  ({(pollingMs / 1000).toFixed(1)}s per check)
                </span>
              </div>
            </div>

            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-lg bg-[#E56B4E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#D45B3E] disabled:opacity-60"
            >
              <Save className="h-3.5 w-3.5" />
              <span>{saving ? 'Saving...' : 'Save Polling Interval'}</span>
            </button>
          </form>
        </section>
      </div>

      {/* System Info & Cloud Connectivity */}
      <div className="lg:col-span-6 space-y-6">
        <section className="rounded-2xl border border-[#EFEFEF] bg-white p-6 shadow-[0_2px_10px_rgba(17,24,39,0.03)]">
          <h3 className="font-display text-base font-semibold text-slate-900">
            System & Cloud Infrastructure Diagnostics
          </h3>
          <p className="mt-1 text-xs text-slate-500">
            Live environment verification for database, object storage, and API health.
          </p>

          {payload && (
            <dl className="mt-5 divide-y divide-slate-100 text-sm">
              <div className="flex items-center justify-between py-2.5">
                <dt className="text-xs text-slate-500">Application Version</dt>
                <dd className="font-mono text-xs font-semibold text-slate-900">
                  v{payload.system.appVersion}
                </dd>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <dt className="text-xs text-slate-500">Runtime</dt>
                <dd className="font-mono text-xs text-slate-700">
                  Node.js {payload.system.nodeVersion} · {payload.system.environment}
                </dd>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <dt className="text-xs text-slate-500">API Health Status</dt>
                <dd>
                  <StatusText status="ACTIVE" activeLabel="Healthy" />
                </dd>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <dt className="text-xs text-slate-500">Database Driver</dt>
                <dd className="text-right">
                  <div className="font-mono text-xs text-slate-900">
                    {payload.system.database.driver}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {payload.system.database.connected
                      ? `Connected (${payload.system.database.databaseName}${
                          payload.system.database.latencyMs !== null
                            ? ` · ${payload.system.database.latencyMs}ms`
                            : ''
                        })`
                      : payload.system.database.configured
                        ? 'MONGODB_URI configured, but connection unreachable'
                        : 'MONGODB_URI not configured (local fallback)'}
                  </div>
                </dd>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <dt className="text-xs text-slate-500">Object Storage</dt>
                <dd className="text-right">
                  <div className="font-mono text-xs text-slate-900">
                    {payload.system.storage.provider}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {payload.system.storage.connected
                      ? `S3 Bucket: ${payload.system.storage.bucketName} (${payload.system.storage.region}${
                          payload.system.storage.latencyMs !== null
                            ? ` · ${payload.system.storage.latencyMs}ms`
                            : ''
                        })`
                      : payload.system.storage.configured
                        ? payload.system.storage.error || 'AWS S3 configured, but bucket check failed'
                        : 'AWS S3 credentials not configured (local fallback)'}
                  </div>
                </dd>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <dt className="text-xs text-slate-500">JWT Signing Key</dt>
                <dd className="font-mono text-xs text-slate-700">
                  {payload.system.jwtSecretConfigured ? 'Configured via env' : 'Runtime ephemeral key'}
                </dd>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <dt className="text-xs text-slate-500">Max Menu Upload Size</dt>
                <dd className="font-mono text-xs text-slate-700">
                  {payload.system.maxMenuFileSizeMb} MB
                </dd>
              </div>
            </dl>
          )}
        </section>

        <section className="rounded-2xl border border-[#EFEFEF] bg-white p-6 shadow-[0_2px_10px_rgba(17,24,39,0.03)]">
          <h3 className="font-display text-base font-semibold text-slate-900">
            Demonstration Environment Reset
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-slate-500">
            Clears restaurant, menu, and subscription records and resets the sequential ID counter
            so the next created restaurant receives <span className="font-mono">REST001</span>.
          </p>
          <button
            type="button"
            onClick={() => setResetModalOpen(true)}
            className="mt-4 inline-flex items-center gap-2 rounded-lg border border-red-200 bg-white px-4 py-2 text-xs font-semibold text-red-700 hover:bg-red-50"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Reset Demo Dataset</span>
          </button>
        </section>
      </div>

      <ConfirmModal
        open={resetModalOpen}
        title="Reset Demonstration Dataset?"
        description="This deletes all restaurants, uploaded menu records, and activity logs, and resets the sequential ID counter so the next restaurant created receives REST001. Your administrator account remains intact."
        confirmLabel="Reset Dataset"
        variant="danger"
        busy={resetting}
        onConfirm={handleResetDemo}
        onCancel={() => setResetModalOpen(false)}
      />
    </div>
  );
}
