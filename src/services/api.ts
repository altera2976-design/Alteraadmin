import axios from 'axios';
import * as SecureStore from 'expo-secure-store';
import { API_URL, STORAGE_KEYS } from '../constants/config';

const api = axios.create({
  baseURL: API_URL,
  headers: {
    'Content-Type': 'application/json',
    'Accept': 'application/json',
  },
  timeout: 45000,
});

// Callback registered by AuthContext so React state stays in sync with SecureStore
let onSessionExpiredCallback: (() => void) | null = null;
export function setOnSessionExpired(cb: (() => void) | null) {
  onSessionExpiredCallback = cb;
}

const isPublicAuthEndpoint = (url?: string): boolean => {
  if (!url) return false;
  return (
    url.includes('/auth/login') ||
    url.includes('/auth/register') ||
    url.includes('/auth/refresh') ||
    url.includes('/auth/logout') ||
    url.includes('/auth/forgot-password') ||
    url.includes('/auth/verify-otp') ||
    url.includes('/auth/reset-password') ||
    url.includes('/auth/google') ||
    url.includes('/auth/superadmin/')
  );
};

// Attach JWT token to every request securely from SecureStore
api.interceptors.request.use(
  async (config) => {
    try {
      if (!isPublicAuthEndpoint(config.url)) {
        const token = await SecureStore.getItemAsync(STORAGE_KEYS.TOKEN);
        if (token && config.headers) {
          if (typeof config.headers.set === 'function') {
            config.headers.set('Authorization', `Bearer ${token}`);
          } else {
            (config.headers as any).Authorization = `Bearer ${token}`;
          }
        }
      }
    } catch (err) {
      console.log('⚠️ SecureStore access warning during request:', err);
    }
    if (typeof FormData !== 'undefined' && config.data instanceof FormData) {
      config.timeout = Math.max(config.timeout || 0, 600000);
    }
    return config;
  },
  (error) => Promise.reject(error)
);

let isClearingSession = false;
let refreshPromise: Promise<string | null> | null = null;

async function clearSessionAndNotify() {
  if (isClearingSession) return;
  isClearingSession = true;
  try {
    await SecureStore.deleteItemAsync(STORAGE_KEYS.TOKEN).catch(() => {});
    await SecureStore.deleteItemAsync(STORAGE_KEYS.REFRESH_TOKEN).catch(() => {});
    await SecureStore.deleteItemAsync(STORAGE_KEYS.USER).catch(() => {});
    if (onSessionExpiredCallback) {
      onSessionExpiredCallback();
    }
  } catch (err) {
    console.error('Failed to wipe SecureStore on session expiry:', err);
  } finally {
    setTimeout(() => {
      isClearingSession = false;
    }, 3000);
  }
}

async function performTokenRefresh(): Promise<string | null> {
  if (refreshPromise) return refreshPromise;

  refreshPromise = (async () => {
    try {
      const refreshToken = await SecureStore.getItemAsync(STORAGE_KEYS.REFRESH_TOKEN);
      if (!refreshToken) {
        return null;
      }

      const res = await axios.post(
        `${API_URL}/auth/refresh`,
        { refreshToken },
        {
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          timeout: 30000,
        }
      );

      const newToken = res.data?.token;
      const newRefreshToken = res.data?.refreshToken;
      if (newToken) {
        await SecureStore.setItemAsync(STORAGE_KEYS.TOKEN, newToken);
        if (newRefreshToken) {
          await SecureStore.setItemAsync(STORAGE_KEYS.REFRESH_TOKEN, newRefreshToken);
        }
        return newToken;
      }
      return null;
    } catch (refreshErr: any) {
      const refreshStatus = refreshErr?.response?.status;
      // Only treat refresh as permanently invalid on explicit 401/403 from server.
      // Transient network errors / timeouts should NOT log the user out.
      if (refreshStatus === 401 || refreshStatus === 403) {
        return null;
      }
      throw refreshErr;
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

// Response interceptor: silently refresh expired access JWTs before logging out
api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error?.config;
    const status = error?.response?.status;

    if (
      status === 401 &&
      originalRequest &&
      !originalRequest._retry &&
      !isPublicAuthEndpoint(originalRequest.url)
    ) {
      originalRequest._retry = true;

      try {
        const newToken = await performTokenRefresh();
        if (newToken) {
          if (originalRequest.headers) {
            if (typeof originalRequest.headers.set === 'function') {
              originalRequest.headers.set('Authorization', `Bearer ${newToken}`);
            } else {
              originalRequest.headers.Authorization = `Bearer ${newToken}`;
            }
          }
          return api(originalRequest);
        }

        // Refresh token missing or explicitly rejected (401/403) -> clear session cleanly
        console.log('🔒 [SECURITY] Session expired and cannot be refreshed. Logging out...');
        await clearSessionAndNotify();
      } catch (networkErr) {
        // Network failure during refresh attempt — preserve existing local session
        console.warn('⚠️ Network warning during token refresh:', (networkErr as any)?.message || networkErr);
      }
    }

    return Promise.reject(error);
  }
);

export default api;
