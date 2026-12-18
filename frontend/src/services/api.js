import axios from 'axios';

const baseURL = import.meta.env.VITE_API_URL || '/api';
const backend = (import.meta.env.VITE_BACKEND_URL || '').replace(/\/$/, '');

export const api = axios.create({ baseURL, withCredentials: true, headers: { 'X-Requested-With': 'XMLHttpRequest' } });

let accessToken = null;
let onSessionLost = () => {};
export const setToken = (t) => { accessToken = t; };
export const onSessionExpired = (fn) => { onSessionLost = fn; };

api.interceptors.request.use((config) => {
  if (accessToken) config.headers.Authorization = `Bearer ${accessToken}`;
  return config;
});

let refreshing = null;
/** One refresh at a time, shared by every caller. */
export function refreshSession() {
  refreshing ||= api.post('/auth/refresh').then((r) => {
    const data = r.data.data;
    accessToken = data?.accessToken || null;
    return data;
  }).finally(() => { refreshing = null; });
  return refreshing;
}

api.interceptors.response.use((r) => r, async (error) => {
  const { config, response } = error;
  if (response?.status === 401 && accessToken && !config._retried && !config.url.startsWith('/auth/')) {
    config._retried = true;
    try {
      const data = await refreshSession();
      if (data) return api(config);
    } catch { /* fall through */ }
    accessToken = null;
    onSessionLost();
  }
  return Promise.reject(error);
});

export const errorMessage = (e) => e?.response?.data?.message || (e?.request && !e.response ? 'Cannot reach the server. Is the backend running?' : e?.message) || 'Something went wrong';
const unwrap = (p) => p.then((r) => r.data.data);
export const get = (url, params) => unwrap(api.get(url, { params }));
export const post = (url, body, config) => api.post(url, body, config).then((r) => r.data);
export const put = (url, body) => api.put(url, body).then((r) => r.data);
export const patch = (url, body) => api.patch(url, body).then((r) => r.data);
export const del = (url, body) => api.delete(url, { data: body }).then((r) => r.data);

export const asset = (url) => (!url ? '/placeholder.svg' : url.startsWith('/uploads/') ? backend + url : url);

/** Authenticated file download (CSV exports, receipts). */
export async function download(url, params, fallbackName) {
  const res = await api.get(url, { params, responseType: 'blob' });
  const name = /filename="([^"]+)"/.exec(res.headers['content-disposition'] || '')?.[1] || fallbackName;
  const href = URL.createObjectURL(res.data);
  const a = Object.assign(document.createElement('a'), { href, download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}
