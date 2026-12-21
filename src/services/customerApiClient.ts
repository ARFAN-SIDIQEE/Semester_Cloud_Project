import axios from 'axios';
import { emitNetworkStatus, isNetworkError } from './apiClient';

let customerMemoryToken: string | null = null;
let customerUnauthorizedHandler: (() => void) | null = null;

export function setCustomerAuthTokenInMemory(token: string | null): void {
  customerMemoryToken = token;
}

export function getCustomerAuthTokenInMemory(): string | null {
  return customerMemoryToken;
}

export function registerCustomerUnauthorizedHandler(handler: (() => void) | null): void {
  customerUnauthorizedHandler = handler;
}

export const customerApiClient = axios.create({
  baseURL: '/api/v1',
  timeout: 10000,
  withCredentials: true,
  headers: {
    'X-Requested-With': 'MenuCloudClient',
  },
});

customerApiClient.interceptors.request.use((config) => {
  if (customerMemoryToken) {
    config.headers.Authorization = `Bearer ${customerMemoryToken}`;
  }
  return config;
});

customerApiClient.interceptors.response.use(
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
      !url.includes('/customer/auth/login') &&
      !url.includes('/customer/auth/me')
    ) {
      customerMemoryToken = null;
      if (customerUnauthorizedHandler) {
        customerUnauthorizedHandler();
      }
    }
    return Promise.reject(error);
  },
);
