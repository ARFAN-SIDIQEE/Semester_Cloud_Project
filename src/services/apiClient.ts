import axios from 'axios';

let memoryToken: string | null = null;
let unauthorizedHandler: (() => void) | null = null;

export function setAuthTokenInMemory(token: string | null): void {
  memoryToken = token;
}

export function getAuthTokenInMemory(): string | null {
  return memoryToken;
}

export function registerUnauthorizedHandler(handler: (() => void) | null): void {
  unauthorizedHandler = handler;
}

export const apiClient = axios.create({
  baseURL: '/api/v1',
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
  (response) => response,
  (error) => {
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
  if (axios.isAxiosError(err)) {
    const serverMsg = (err.response?.data as { message?: string } | undefined)?.message;
    if (serverMsg) return serverMsg;
    if (err.message) return err.message;
  }
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}
