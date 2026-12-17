import { Eye, EyeOff, Lock, ShieldCheck } from 'lucide-react';
import React, { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { extractApiErrorMessage } from '../services/apiClient';
import { validateEmail, validateStrongPassword } from '../validators/clientValidators';

export function LoginPage() {
  const { admin, loading, needsSetup, login, setupInitialAdmin } = useAuth();
  const navigate = useNavigate();

  const [name, setName] = useState('Platform Administrator');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dbWarning, setDbWarning] = useState<string | null>(null);

  React.useEffect(() => {
    let active = true;
    fetch('/api/v1/health?scope=db')
      .then((r) => r.json())
      .then((json) => {
        if (!active) return;
        const db = json?.data?.database;
        if (db?.configured && !db?.connected) {
          setDbWarning(
            'MongoDB Atlas is configured but currently unreachable. Add 0.0.0.0/0 to Network Access in MongoDB Atlas to enable sign-in.',
          );
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-6">
        <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-8">
          <div className="h-6 w-40 rounded bg-slate-100 animate-pulse" />
          <div className="mt-4 h-4 w-64 rounded bg-slate-100 animate-pulse" />
          <div className="mt-8 space-y-4">
            <div className="h-10 w-full rounded-lg bg-slate-100 animate-pulse" />
            <div className="h-10 w-full rounded-lg bg-slate-100 animate-pulse" />
          </div>
        </div>
      </div>
    );
  }

  if (admin) {
    return <Navigate to="/admin/overview" replace />;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const emailErr = validateEmail(email);
    if (emailErr) {
      setError(emailErr);
      return;
    }

    if (needsSetup) {
      if (name.trim().length < 2) {
        setError('Administrator name must be at least 2 characters.');
        return;
      }
      const passErr = validateStrongPassword(password);
      if (passErr) {
        setError(passErr);
        return;
      }
    } else if (!password) {
      setError('Password is required.');
      return;
    }

    setSubmitting(true);
    try {
      if (needsSetup) {
        await setupInitialAdmin(name.trim(), email.trim(), password);
      } else {
        await login(email.trim(), password);
      }
      navigate('/admin/overview', { replace: true });
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Authentication failed. Check your credentials.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8F9FA] flex flex-col justify-between p-6 sm:p-10">
      <div className="mx-auto w-full max-w-5xl flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#E56B4E] text-white font-display font-bold text-sm shadow-xs">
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
          <span className="font-display text-lg font-bold tracking-tight text-[#1A1D1F]">
            Restroq
          </span>
        </div>
      </div>

      <div className="mx-auto my-10 grid w-full max-w-5xl grid-cols-1 gap-8 lg:grid-cols-12 lg:items-stretch">
        <div className="lg:col-span-7 flex flex-col justify-center pr-0 lg:pr-8">
          <p className="text-xs font-semibold tracking-wide text-[#E56B4E] uppercase">
            Multi-Restaurant Digital Signage Platform
          </p>
          <h1 className="mt-3 font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#1A1D1F] [text-wrap:balance]">
            Centralized menu control for every restaurant display.
          </h1>
          <p className="mt-4 text-base leading-relaxed text-[#6F767E] max-w-xl">
            Manage restaurant records, publish versioned menu images to cloud storage, control
            subscriptions, and push automatic updates to dedicated customer display screens.
          </p>
        </div>

        <div className="lg:col-span-5">
          <div className="h-full rounded-2xl border border-[#EFEFEF] bg-white p-7 sm:p-8 shadow-[0_4px_20px_rgba(17,24,39,0.04)] flex flex-col justify-center">
            <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
              {needsSetup ? (
                <ShieldCheck className="h-4 w-4 text-emerald-600" />
              ) : (
                <Lock className="h-4 w-4 text-slate-600" />
              )}
              <span>
                {needsSetup ? 'One-Time Initial Setup' : 'Authorized Administrator Access'}
              </span>
            </div>

            <h2 className="mt-2 font-display text-xl font-bold text-slate-900">
              {needsSetup ? 'Create Administrator Account' : 'Sign in to Admin Dashboard'}
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              {needsSetup
                ? 'No administrator account exists yet. Claim the primary admin credentials below to lock setup.'
                : 'Enter your administrator email and password to manage restaurants and menus.'}
            </p>

            {dbWarning && !error && (
              <div
                role="status"
                className="mt-5 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
              >
                {dbWarning}
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="mt-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
              >
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
              {needsSetup && (
                <div>
                  <label htmlFor="admin-name" className="block text-sm font-medium text-slate-700">
                    Administrator Name
                  </label>
                  <input
                    id="admin-name"
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
                    placeholder="Platform Administrator"
                  />
                </div>
              )}

              <div>
                <label htmlFor="admin-email" className="block text-sm font-medium text-slate-700">
                  Email Address
                </label>
                <input
                  id="admin-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
                  placeholder="admin@menucloud.local"
                />
              </div>

              <div>
                <label htmlFor="admin-password" className="block text-sm font-medium text-slate-700">
                  Password
                </label>
                <div className="relative mt-1.5">
                  <input
                    id="admin-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete={needsSetup ? 'new-password' : 'current-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 pr-10 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
                    placeholder={needsSetup ? 'Min 8 chars, upper/lower/digit' : 'Enter password'}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-700"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                {needsSetup && (
                  <p className="mt-1.5 text-xs text-slate-500">
                    Must contain at least 8 characters including uppercase, lowercase, and a number.
                  </p>
                )}
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-xl bg-[#E56B4E] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#D45B3E] transition-colors disabled:opacity-60"
              >
                {submitting
                  ? 'Authenticating...'
                  : needsSetup
                    ? 'Initialize Admin Account'
                    : 'Sign In'}
              </button>
            </form>
          </div>
        </div>
      </div>

      <footer className="mx-auto w-full max-w-5xl border-t border-slate-200 pt-4 text-xs text-slate-500 flex flex-wrap items-center justify-between gap-2">
        <span>MenuCloud Digital Menu Management System</span>
        <span>Protected by JWT & Role-Based Access Control</span>
      </footer>
    </div>
  );
}
