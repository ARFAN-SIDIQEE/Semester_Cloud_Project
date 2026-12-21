import {
  Eye,
  EyeOff,
  Lock,
  Pause,
  Play,
  ShieldCheck,
  UtensilsCrossed,
  WifiOff,
} from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { NoInternetView, useNetworkStatus } from '../components/NoInternetState';
import { LOGIN_SHOWCASE_SCENES } from '../components/foodAssets';
import { useAuth } from '../hooks/useAuth';
import { extractApiErrorMessage } from '../services/apiClient';
import { validateEmail, validateStrongPassword } from '../validators/clientValidators';

const SCENE_DURATION_MS = 6500;

export function LoginPage() {
  const { admin, loading, needsSetup, login, setupInitialAdmin } = useAuth();
  const { isOffline, checkConnection, checking } = useNetworkStatus();
  const navigate = useNavigate();

  const [name, setName] = useState('Platform Administrator');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dbWarning, setDbWarning] = useState<string | null>(null);

  const [activeSceneIndex, setActiveSceneIndex] = useState(0);
  const [motionPaused, setMotionPaused] = useState(false);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 5000);
    fetch('/api/v1/health?scope=db', { signal: controller.signal })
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
      .catch(() => undefined)
      .finally(() => window.clearTimeout(timer));
    return () => {
      active = false;
      window.clearTimeout(timer);
      controller.abort();
    };
  }, []);

  useEffect(() => {
    if (motionPaused) return;
    const timer = window.setInterval(() => {
      setActiveSceneIndex((prev) => (prev + 1) % LOGIN_SHOWCASE_SCENES.length);
    }, SCENE_DURATION_MS);
    return () => window.clearInterval(timer);
  }, [motionPaused]);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#111827] flex items-center justify-center p-6">
        <div className="w-full max-w-md rounded-2xl border border-white/15 bg-white/95 p-8 shadow-2xl">
          <div className="h-6 w-40 rounded bg-[#F5F6F8] animate-pulse" />
          <div className="mt-4 h-4 w-64 rounded bg-[#F5F6F8] animate-pulse" />
          <div className="mt-8 space-y-4">
            <div className="h-11 w-full rounded-lg bg-[#F5F6F8] animate-pulse" />
            <div className="h-11 w-full rounded-lg bg-[#F5F6F8] animate-pulse" />
          </div>
        </div>
      </div>
    );
  }

  if (isOffline && !admin) {
    return <NoInternetView />;
  }

  if (admin) {
    return <Navigate to="/admin/overview" replace />;
  }

  const activeScene = LOGIN_SHOWCASE_SCENES[activeSceneIndex] || LOGIN_SHOWCASE_SCENES[0];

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
    <div className="relative min-h-screen w-full overflow-hidden bg-[#0B0F17] flex flex-col">
      {/* Full-Bleed Animated Culinary Background Slideshow */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
        {LOGIN_SHOWCASE_SCENES.map((scene, index) => {
          const isActive = index === activeSceneIndex;
          const imgFailed = failedImages[scene.id];
          if (imgFailed) {
            return (
              <div
                key={scene.id}
                className={`absolute inset-0 bg-gradient-to-br from-[#1F2937] via-[#111827] to-[#090D16] flex items-center justify-center transition-opacity duration-1000 ease-in-out ${
                  isActive ? 'opacity-100' : 'opacity-0'
                }`}
              >
                <UtensilsCrossed className="h-28 w-28 text-white/10" />
              </div>
            );
          }

          return (
            <img
              key={scene.id}
              src={scene.image}
              alt={scene.alt}
              referrerPolicy="no-referrer"
              onError={() => setFailedImages((prev) => ({ ...prev, [scene.id]: true }))}
              className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-[1200ms] ease-in-out ${
                isActive ? 'opacity-100' : 'opacity-0'
              } ${!motionPaused && isActive ? 'animate-kenburns' : 'scale-[1.03]'}`}
            />
          );
        })}

        {/* Layered Atmospheric Scrim for effortless foreground readability */}
        <div className="absolute inset-0 bg-gradient-to-r from-[#090D16]/88 via-[#090D16]/58 to-[#090D16]/72" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#090D16]/85 via-transparent to-[#090D16]/45" />
      </div>

      {/* Top Brand Header */}
      <header className="relative z-10 flex items-center justify-between px-6 py-6 sm:px-10 lg:px-14">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#D9531E] text-white shadow-lg shadow-[#D9531E]/30">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              className="h-5 w-5"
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
          <span className="font-display text-xl font-bold tracking-tight text-white">MenuCast</span>
        </div>

        <button
          type="button"
          onClick={() => setMotionPaused((prev) => !prev)}
          className="hidden sm:inline-flex h-9 items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3.5 text-xs font-medium text-white backdrop-blur-md hover:bg-white/20 transition-colors"
          aria-label={motionPaused ? 'Play background scenes' : 'Pause background scenes'}
        >
          {motionPaused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
          <span>{motionPaused ? 'Play backdrop' : 'Pause backdrop'}</span>
        </button>
      </header>

      {/* Main Split Stage Floating Over Background */}
      <main className="relative z-10 flex-1 flex items-center justify-center px-6 py-6 sm:px-10 lg:px-14">
        <div className="w-full max-w-[1220px] grid grid-cols-1 gap-10 lg:grid-cols-12 lg:items-center">
          {/* Left Editorial Showcase Copy */}
          <div className="hidden lg:flex lg:col-span-7 flex-col justify-center pr-8">
            <p className="font-mono text-xs font-semibold uppercase tracking-[0.16em] text-[#FDBA74]">
              {activeScene.caption}
            </p>
            <h1
              key={activeScene.id}
              className="mt-4 font-display text-4xl xl:text-5xl font-bold leading-[1.08] tracking-tight text-white [text-wrap:balance] transition-opacity duration-500"
            >
              {activeScene.headline}
            </h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-white/80">
              {activeScene.subheadline}
            </p>

            {/* Scene Selector Strip */}
            <div className="mt-8 flex items-center gap-3">
              {LOGIN_SHOWCASE_SCENES.map((scene, index) => {
                const isActive = index === activeSceneIndex;
                return (
                  <button
                    key={scene.id}
                    type="button"
                    onClick={() => setActiveSceneIndex(index)}
                    className={`h-1.5 rounded-full transition-all duration-300 ${
                      isActive
                        ? 'w-12 bg-[#D9531E]'
                        : 'w-6 bg-white/30 hover:bg-white/55'
                    }`}
                    aria-label={`View scene: ${scene.caption}`}
                  />
                );
              })}
              <span className="ml-2 font-mono text-xs text-white/60 tabular-nums">
                0{activeSceneIndex + 1} / 0{LOGIN_SHOWCASE_SCENES.length}
              </span>
            </div>
          </div>

          {/* Right Elevated Sign-In Card */}
          <div className="lg:col-span-5 flex justify-center lg:justify-end">
            <div className="w-full max-w-md rounded-2xl border border-white/40 bg-white/95 p-7 sm:p-9 shadow-2xl backdrop-blur-xl">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#5F6B7A]">
                {needsSetup ? (
                  <ShieldCheck className="h-4 w-4 text-[#15803D]" />
                ) : (
                  <Lock className="h-4 w-4 text-[#D9531E]" />
                )}
                <span>{needsSetup ? 'One-Time Initial Setup' : 'Administrator Sign In'}</span>
              </div>

              <h2 className="mt-2 font-display text-2xl font-bold tracking-tight text-[#111827]">
                {needsSetup ? 'Create Admin Account' : 'Welcome back'}
              </h2>
              <p className="mt-1.5 text-sm text-[#5F6B7A]">
                {needsSetup
                  ? 'Set up your primary administrator account to lock initial setup.'
                  : 'Sign in with your administrator email and password to manage MenuCast.'}
              </p>

              {isOffline && (
                <div
                  role="alert"
                  className="mt-5 flex items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800"
                >
                  <div className="flex items-center gap-2">
                    <WifiOff className="h-4 w-4 shrink-0" />
                    <span>No internet connection detected.</span>
                  </div>
                  <button
                    type="button"
                    onClick={checkConnection}
                    disabled={checking}
                    className="font-semibold underline whitespace-nowrap"
                  >
                    {checking ? 'Checking...' : 'Retry'}
                  </button>
                </div>
              )}

              {dbWarning && !error && !isOffline && (
                <div
                  role="status"
                  className="mt-5 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs leading-relaxed text-amber-900"
                >
                  {dbWarning}
                </div>
              )}

              {error && (
                <div
                  role="alert"
                  className="mt-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs leading-relaxed text-red-800"
                >
                  {error}
                </div>
              )}

              <form onSubmit={handleSubmit} className="mt-6 space-y-4">
                {needsSetup && (
                  <div>
                    <label
                      htmlFor="admin-name"
                      className="block text-sm font-medium text-[#111827]"
                    >
                      Administrator Name
                    </label>
                    <input
                      id="admin-name"
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className="mt-1.5 h-11 w-full rounded-lg border border-[#E6E8EC] bg-white px-3.5 text-sm text-[#111827] focus:border-[#D9531E] focus:outline-none transition-colors"
                      placeholder="Platform Administrator"
                    />
                  </div>
                )}

                <div>
                  <label htmlFor="admin-email" className="block text-sm font-medium text-[#111827]">
                    Email Address
                  </label>
                  <input
                    id="admin-email"
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="mt-1.5 h-11 w-full rounded-lg border border-[#E6E8EC] bg-white px-3.5 text-sm text-[#111827] focus:border-[#D9531E] focus:outline-none transition-colors"
                    placeholder="admin@menucast.app"
                  />
                </div>

                <div>
                  <label
                    htmlFor="admin-password"
                    className="block text-sm font-medium text-[#111827]"
                  >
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
                      className="h-11 w-full rounded-lg border border-[#E6E8EC] bg-white px-3.5 pr-11 text-sm text-[#111827] focus:border-[#D9531E] focus:outline-none transition-colors"
                      placeholder={needsSetup ? 'Min 8 chars, upper/lower/digit' : 'Enter password'}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-2 text-[#5F6B7A] hover:text-[#111827]"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                  {needsSetup && (
                    <p className="mt-1.5 text-xs text-[#5F6B7A]">
                      Minimum 8 characters with uppercase, lowercase, and a number.
                    </p>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="mt-2 h-11 w-full rounded-lg bg-[#D9531E] px-4 text-sm font-semibold text-white hover:bg-[#B84214] transition-colors disabled:opacity-60 shadow-sm"
                >
                  {submitting
                    ? 'Authenticating...'
                    : needsSetup
                      ? 'Initialize Admin Account'
                      : 'Sign In'}
                </button>
              </form>

              <div className="mt-6 border-t border-[#E6E8EC] pt-4 text-center space-y-2">
                <p className="text-xs text-[#5F6B7A]">
                  Restaurant owner?{' '}
                  <Link
                    to="/customer/login"
                    className="font-semibold text-[#D9531E] hover:underline"
                  >
                    Sign in to Customer Portal
                  </Link>
                </p>
                <p className="text-[11px] text-[#5F6B7A]/80">
                  Protected authentication · MenuCast Platform
                </p>
              </div>
            </div>
          </div>
        </div>
      </main>

      {/* Subtle Bottom Footer */}
      <footer className="relative z-10 px-6 py-5 sm:px-10 lg:px-14 flex flex-wrap items-center justify-between gap-2 text-xs text-white/60">
        <span>MenuCast Digital Menu Signage</span>
        <span className="hidden sm:inline">Powered by Cloud Object Storage & Real-Time Sync</span>
      </footer>
    </div>
  );
}
