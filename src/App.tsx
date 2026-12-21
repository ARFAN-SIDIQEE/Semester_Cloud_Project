import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { NetworkStatusProvider } from './components/NoInternetState';
import { RouteErrorBoundary, isDynamicImportError } from './components/RouteErrorBoundary';
import { AuthProvider, useAuth } from './hooks/useAuth';
import { CustomerAuthProvider, useCustomerAuth } from './hooks/useCustomerAuth';
import { AdminLayout } from './layouts/AdminLayout';
import { CustomerDashboardPage } from './pages/CustomerDashboardPage';
import { CustomerDisplayPage } from './pages/CustomerDisplayPage';
import { CustomerLoginPage } from './pages/CustomerLoginPage';
import { CustomersPage } from './pages/CustomersPage';
import { DigitalDisplaysPage } from './pages/DigitalDisplaysPage';
import { DocumentsPage } from './pages/DocumentsPage';
import { DynamicMenuPage } from './pages/DynamicMenuPage';
import { LoginPage } from './pages/LoginPage';
import { MenuManagementPage } from './pages/MenuManagementPage';
import { RestaurantsPage } from './pages/RestaurantsPage';
import { SettingsPage } from './pages/SettingsPage';
import { SubscriptionsPage } from './pages/SubscriptionsPage';

function lazyWithRetry<T extends React.ComponentType<unknown>>(
  importer: () => Promise<{ default: T }>,
) {
  return lazy(async () => {
    try {
      const mod = await importer();
      if (typeof window !== 'undefined') {
        sessionStorage.removeItem('menucast_chunk_reload_once');
      }
      return mod;
    } catch (error) {
      if (isDynamicImportError(error)) {
        await new Promise((resolve) => setTimeout(resolve, 250));
        return importer();
      }
      throw error;
    }
  });
}

const OverviewPage = lazyWithRetry(() =>
  import('./pages/OverviewPage').then((m) => ({ default: m.OverviewPage })),
);
const QrCodesPage = lazyWithRetry(() =>
  import('./pages/QrCodesPage').then((m) => ({ default: m.QrCodesPage })),
);

function RouteLoadingFallback({ label = 'Loading...' }: { label?: string }) {
  const [takingLong, setTakingLong] = React.useState(false);

  React.useEffect(() => {
    const timer = window.setTimeout(() => setTakingLong(true), 3500);
    return () => window.clearTimeout(timer);
  }, []);

  return (
    <div className="min-h-screen bg-[#F5F6F8] flex items-center justify-center p-6">
      <div className="flex flex-col items-center gap-3 text-center">
        <div className="h-6 w-6 rounded-full border-2 border-[#E6E8EC] border-t-[#D9531E] animate-spin" />
        <div className="text-sm font-medium text-[#5F6B7A]">{label}</div>
        {takingLong && (
          <div className="mt-1 flex items-center gap-3 text-xs">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="font-semibold text-[#111827] underline hover:text-[#D9531E]"
            >
              Retry
            </button>
            <a href="/login" className="text-[#5F6B7A] hover:text-[#111827] underline">
              Go to Sign In
            </a>
          </div>
        )}
      </div>
    </div>
  );
}

function ProtectedAdminRoute({ children }: { children: React.ReactNode }) {
  const { admin, loading } = useAuth();

  if (loading) {
    return <RouteLoadingFallback label="Verifying administrator session..." />;
  }

  if (!admin) {
    return <Navigate to="/login" replace />;
  }

  return <>{children}</>;
}

function ProtectedCustomerRoute({ children }: { children: React.ReactNode }) {
  const { customer, loading } = useCustomerAuth();

  if (loading) {
    return <RouteLoadingFallback label="Verifying restaurant owner session..." />;
  }

  if (!customer) {
    return <Navigate to="/customer/login" replace />;
  }

  return <>{children}</>;
}

export default function App() {
  return (
    <NetworkStatusProvider>
      <AuthProvider>
        <CustomerAuthProvider>
          <BrowserRouter>
            <RouteErrorBoundary>
              <Suspense fallback={<RouteLoadingFallback />}>
                <Routes>
                  {/* Admin & Public Auth Routes */}
                  <Route path="/login" element={<LoginPage />} />
                  <Route path="/documents" element={<DocumentsPage />} />
                  <Route path="/display/:restaurantId" element={<CustomerDisplayPage />} />

                  {/* Restaurant Owner Customer Portal Routes */}
                  <Route path="/customer/login" element={<CustomerLoginPage />} />
                  <Route
                    path="/customer/dashboard"
                    element={
                      <ProtectedCustomerRoute>
                        <CustomerDashboardPage />
                      </ProtectedCustomerRoute>
                    }
                  />
                  <Route
                    path="/customer"
                    element={<Navigate to="/customer/dashboard" replace />}
                  />

                  {/* Admin Dashboard Routes */}
                  <Route
                    path="/admin"
                    element={
                      <ProtectedAdminRoute>
                        <AdminLayout />
                      </ProtectedAdminRoute>
                    }
                  >
                    <Route index element={<Navigate to="/admin/overview" replace />} />
                    <Route path="overview" element={<OverviewPage />} />
                    <Route path="restaurants" element={<RestaurantsPage />} />
                    <Route path="dynamic-menu" element={<DynamicMenuPage />} />
                    <Route path="menus" element={<MenuManagementPage />} />
                    <Route path="displays" element={<DigitalDisplaysPage />} />
                    <Route path="qr-codes" element={<QrCodesPage />} />
                    <Route path="customers" element={<CustomersPage />} />
                    <Route path="subscriptions" element={<SubscriptionsPage />} />
                    <Route path="settings" element={<SettingsPage />} />
                  </Route>

                  <Route path="/" element={<Navigate to="/admin/overview" replace />} />
                  <Route path="*" element={<Navigate to="/admin/overview" replace />} />
                </Routes>
              </Suspense>
            </RouteErrorBoundary>
          </BrowserRouter>
        </CustomerAuthProvider>
      </AuthProvider>
    </NetworkStatusProvider>
  );
}
