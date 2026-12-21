import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  customerApiClient,
  registerCustomerUnauthorizedHandler,
  setCustomerAuthTokenInMemory,
} from '../services/customerApiClient';
import type {
  ApiSuccessEnvelope,
  CustomerUser,
  EffectiveSubscriptionInfo,
  Restaurant,
} from '../types/api';

interface CustomerAuthContextValue {
  customer: CustomerUser | null;
  restaurant: Restaurant | null;
  subscription: EffectiveSubscriptionInfo | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshSession: () => Promise<void>;
}

const CustomerAuthContext = createContext<CustomerAuthContextValue | null>(null);

export function CustomerAuthProvider({ children }: { children: React.ReactNode }) {
  const [customer, setCustomer] = useState<CustomerUser | null>(null);
  const [restaurant, setRestaurant] = useState<Restaurant | null>(null);
  const [subscription, setSubscription] = useState<EffectiveSubscriptionInfo | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshSession = useCallback(async (opts?: { silent?: boolean; force?: boolean }) => {
    const pathname = typeof window !== 'undefined' ? window.location.pathname : '/';
    if (!opts?.force && !pathname.startsWith('/customer')) {
      setLoading(false);
      return;
    }

    if (!opts?.silent) {
      setLoading(true);
    }
    try {
      const res = await customerApiClient.get<
        ApiSuccessEnvelope<{
          customer: CustomerUser;
          restaurant: Restaurant | null;
          subscription: EffectiveSubscriptionInfo;
        }>
      >('/customer/auth/me', { timeout: 6000 });
      setCustomer(res.data.data.customer);
      setRestaurant(res.data.data.restaurant);
      setSubscription(res.data.data.subscription);
    } catch {
      setCustomer(null);
      setRestaurant(null);
      setSubscription(null);
      setCustomerAuthTokenInMemory(null);
    } finally {
      if (!opts?.silent) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    refreshSession();
    registerCustomerUnauthorizedHandler(() => {
      setCustomer(null);
      setRestaurant(null);
      setSubscription(null);
      setCustomerAuthTokenInMemory(null);
    });
    return () => registerCustomerUnauthorizedHandler(null);
  }, [refreshSession]);

  const login = useCallback(
    async (email: string, password: string) => {
      const res = await customerApiClient.post<
        ApiSuccessEnvelope<{ customer: CustomerUser; token: string; expiresIn: string }>
      >('/customer/auth/login', { email, password });
      setCustomerAuthTokenInMemory(res.data.data.token);
      setCustomer(res.data.data.customer);
      await refreshSession({ silent: true, force: true });
    },
    [refreshSession],
  );

  const logout = useCallback(async () => {
    try {
      await customerApiClient.post('/customer/auth/logout');
    } catch {
      // Clear client session even if token already expired
    } finally {
      setCustomerAuthTokenInMemory(null);
      setCustomer(null);
      setRestaurant(null);
      setSubscription(null);
    }
  }, []);

  return (
    <CustomerAuthContext.Provider
      value={{
        customer,
        restaurant,
        subscription,
        loading,
        login,
        logout,
        refreshSession,
      }}
    >
      {children}
    </CustomerAuthContext.Provider>
  );
}

export function useCustomerAuth(): CustomerAuthContextValue {
  const ctx = useContext(CustomerAuthContext);
  if (!ctx) throw new Error('useCustomerAuth must be used inside CustomerAuthProvider');
  return ctx;
}
