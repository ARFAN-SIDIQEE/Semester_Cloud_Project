import axios from 'axios';

let memoryToken: string | null = null;
let unauthorizedHandler: (() => void) | null = null;
type NetworkStatusListener = (offline: boolean) => void;
const networkListeners = new Set<NetworkStatusListener>();

export function setAuthTokenInMemory(token: string | null): void {
  memoryToken = token;
}

export function getAuthTokenInMemory(): string | null {
  return memoryToken;
}

export function registerUnauthorizedHandler(handler: (() => void) | null): void {
  unauthorizedHandler = handler;
}

export function subscribeNetworkStatus(listener: NetworkStatusListener): () => void {
  networkListeners.add(listener);
  return () => {
    networkListeners.delete(listener);
  };
}

export function emitNetworkStatus(offline: boolean): void {
  for (const listener of networkListeners) {
    listener(offline);
  }
}

export function isNetworkError(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return true;
  }
  if (axios.isAxiosError(err)) {
    if (err.code === 'ERR_CANCELED') return false;
    return !err.response || err.code === 'ERR_NETWORK' || err.message === 'Network Error';
  }
  if (err instanceof TypeError && /failed to fetch|networkerror|load failed/i.test(err.message)) {
    return true;
  }
  return false;
}

export const apiClient = axios.create({
  baseURL: '/api/v1',
  timeout: 10000,
  withCredentials: true,
  headers: {
    'X-Requested-With': 'MenuCloudClient',
  },
});

apiClient.interceptors.request.use((config) => {
  if (memoryToken) {
    config.headers.Authorization = `Bearer ${memoryToken}`;
  }
  return config;
});

apiClient.interceptors.response.use(
  (response) => {
    emitNetworkStatus(false);
    return response;
  },
  (error) => {
    if (isNetworkError(error)) {
      emitNetworkStatus(true);
    } else if (axios.isAxiosError(error) && error.response) {
      emitNetworkStatus(false);
    }

    const status = error?.response?.status;
    const url = String(error?.config?.url || '');
    if (
      status === 401 &&
      !url.includes('/auth/login') &&
      !url.includes('/auth/setup') &&
      !url.includes('/auth/me')
    ) {
      memoryToken = null;
      if (unauthorizedHandler) {
        unauthorizedHandler();
      }
    }
    return Promise.reject(error);
  },
);

export function extractApiErrorMessage(err: unknown, fallback = 'Request failed'): string {
  if (isNetworkError(err)) {
    return 'No internet connection. Please check your network and try again.';
  }
  if (axios.isAxiosError(err)) {
    const serverMsg = (err.response?.data as { message?: string } | undefined)?.message;
    if (serverMsg) return serverMsg;
    if (err.message) return err.message;
  }
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}
