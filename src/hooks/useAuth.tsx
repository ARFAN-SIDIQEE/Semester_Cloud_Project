import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  apiClient,
  registerUnauthorizedHandler,
  setAuthTokenInMemory,
} from '../services/apiClient';
import type { AdminUser, ApiSuccessEnvelope } from '../types/api';

interface AuthContextValue {
  admin: AdminUser | null;
  loading: boolean;
  needsSetup: boolean;
  envConfigured: boolean;
  login: (email: string, password: string) => Promise<void>;
  setupInitialAdmin: (name: string, email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshSession: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [admin, setAdmin] = useState<AdminUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [envConfigured, setEnvConfigured] = useState(false);

  const refreshSession = useCallback(async () => {
    setLoading(true);
    try {
      const bootRes = await apiClient.get<
        ApiSuccessEnvelope<{ needsSetup: boolean; envConfigured: boolean }>
      >('/auth/bootstrap-status');
      setNeedsSetup(bootRes.data.data.needsSetup);
      setEnvConfigured(bootRes.data.data.envConfigured);

      if (!bootRes.data.data.needsSetup) {
        try {
          const meRes = await apiClient.get<ApiSuccessEnvelope<{ admin: AdminUser }>>('/auth/me');
          setAdmin(meRes.data.data.admin);
        } catch {
          setAdmin(null);
          setAuthTokenInMemory(null);
        }
      } else {
        setAdmin(null);
      }
    } catch {
      setAdmin(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshSession();
    registerUnauthorizedHandler(() => {
      setAdmin(null);
      setAuthTokenInMemory(null);
    });
    return () => registerUnauthorizedHandler(null);
  }, [refreshSession]);

  const login = useCallback(async (email: string, password: string) => {
    const res = await apiClient.post<
      ApiSuccessEnvelope<{ admin: AdminUser; token: string; expiresIn: string }>
    >('/auth/login', { email, password });
    setAuthTokenInMemory(res.data.data.token);
    setAdmin(res.data.data.admin);
    setNeedsSetup(false);
  }, []);

  const setupInitialAdmin = useCallback(async (name: string, email: string, password: string) => {
    const res = await apiClient.post<
      ApiSuccessEnvelope<{ admin: AdminUser; token: string; expiresIn: string }>
    >('/auth/setup', { name, email, password });
    setAuthTokenInMemory(res.data.data.token);
    setAdmin(res.data.data.admin);
    setNeedsSetup(false);
  }, []);

  const logout = useCallback(async () => {
    try {
      await apiClient.post('/auth/logout');
    } catch {
      // Clear client session even if token already expired
    } finally {
      setAuthTokenInMemory(null);
      setAdmin(null);
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{
        admin,
        loading,
        needsSetup,
        envConfigured,
        login,
        setupInitialAdmin,
        logout,
        refreshSession,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
