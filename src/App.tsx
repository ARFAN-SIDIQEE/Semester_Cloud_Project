import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './hooks/useAuth';
import { AdminLayout } from './layouts/AdminLayout';
import { CustomerDisplayPage } from './pages/CustomerDisplayPage';
import { DigitalDisplaysPage } from './pages/DigitalDisplaysPage';
import { LoginPage } from './pages/LoginPage';
import { MenuManagementPage } from './pages/MenuManagementPage';
import { OverviewPage } from './pages/OverviewPage';
import { RestaurantsPage } from './pages/RestaurantsPage';
import { SettingsPage } from './pages/SettingsPage';
import { SubscriptionsPage } from './pages/SubscriptionsPage';

function ProtectedAdminRoute({ children }: { children: React.ReactNode }) {
  const { admin, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-6">
        <div className="text-sm font-medium text-slate-500">Verifying administrator session...</div>
      </div>
    );
  }

  if (!admin) {
    return <Navigate to="/login" replace />;
  }

  return <>{children}</>;
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/display/:restaurantId" element={<CustomerDisplayPage />} />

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
            <Route path="menus" element={<MenuManagementPage />} />
            <Route path="displays" element={<DigitalDisplaysPage />} />
            <Route path="subscriptions" element={<SubscriptionsPage />} />
            <Route path="settings" element={<SettingsPage />} />
          </Route>

          <Route path="/" element={<Navigate to="/admin/overview" replace />} />
          <Route path="*" element={<Navigate to="/admin/overview" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
