import axios from 'axios';
import { useAuthStore } from '../stores/authStore';

const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:3001/api';

const api = axios.create({
  baseURL: API_BASE,
  timeout: 25000,
  headers: { 'Content-Type': 'application/json' },
});

// Attach access token to every request
api.interceptors.request.use((config) => {
  const token = useAuthStore.getState().accessToken;
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// Shared refresh lock so parallel 401 responses trigger ONE refresh request
let refreshPromise: Promise<string> | null = null;

function redirectToLoginIfNeeded() {
  const path = window.location.pathname;
  if (!path.includes('/login') && !path.startsWith('/scan') && !path.startsWith('/supervisor-scan')) {
    window.location.href = '/login';
  }
}

// Auto-refresh token on 401
api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;

    if (error.response?.status === 401 && originalRequest && !originalRequest._retry) {
      originalRequest._retry = true;
      const refreshToken = useAuthStore.getState().refreshToken;

      if (refreshToken) {
        try {
          if (!refreshPromise) {
            refreshPromise = axios
              .post(`${API_BASE}/auth/refresh`, { refreshToken }, { timeout: 15000 })
              .then(({ data }) => {
                const { accessToken, refreshToken: newRefresh } = data.data;
                useAuthStore.getState().setTokens(accessToken, newRefresh);
                return accessToken as string;
              })
              .finally(() => {
                refreshPromise = null;
              });
          }

          const newAccessToken = await refreshPromise;
          originalRequest.headers.Authorization = `Bearer ${newAccessToken}`;
          return api(originalRequest);
        } catch {
          useAuthStore.getState().logout();
          redirectToLoginIfNeeded();
        }
      } else {
        useAuthStore.getState().logout();
        redirectToLoginIfNeeded();
      }
    }

    return Promise.reject(error);
  }
);

export default api;
