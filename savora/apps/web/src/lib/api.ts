import axios, { AxiosError } from 'axios';
import { useUserStore } from '../stores/useUserStore';

const api = axios.create({ baseURL: import.meta.env.VITE_API_URL ?? '/api', timeout: 30000 });

api.interceptors.request.use((config) => {
  const token = useUserStore.getState().token;
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

api.interceptors.response.use(
  (r) => r,
  (error: AxiosError) => {
    if (error.response?.status === 401 && useUserStore.getState().token) useUserStore.getState().logout();
    return Promise.reject(error);
  }
);

export interface ApiProblem {
  status: number;
  message: string;
  code: string | null;
  data: Record<string, unknown>;
}

/** Plain-language error for any failed request. */
export function problem(e: unknown): ApiProblem {
  const err = e as AxiosError<{ error?: string; code?: string }>;
  if (err?.response) {
    const data = (err.response.data ?? {}) as Record<string, unknown>;
    return { status: err.response.status, message: (data.error as string) ?? 'Something went wrong. Please try again.', code: (data.code as string) ?? null, data };
  }
  if (err?.code === 'ECONNABORTED') return { status: 0, message: 'This is taking too long. Please try again.', code: 'timeout', data: {} };
  return { status: 0, message: 'You seem to be offline. Check your connection and try again.', code: 'network', data: {} };
}

export const newKey = (): string => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);

export function track(name: string, props: Record<string, string | number | boolean | null> = {}): void {
  api.post('/events', { name, props }).catch(() => {});
}

export default api;
