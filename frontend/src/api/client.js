import axios from 'axios';

export const TOKEN_KEY = 'aft-token';
export const USER_KEY = 'aft-user';

// Dev: Vite on :5173, API on :5000. Production single-container deploy:
// frontend and API share an origin, so default to a relative /api.
const defaultBaseUrl = ['localhost', '127.0.0.1'].includes(window.location.hostname)
  ? 'http://localhost:5000/api'
  : '/api';

const client = axios.create({
  baseURL: import.meta.env.VITE_API_URL || defaultBaseUrl,
});

client.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_KEY);
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

client.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error?.response?.status;
    const url = error?.config?.url || '';
    const isAuthCall = url.includes('/auth/login') || url.includes('/auth/register') || url.includes('/auth/demo');
    if (status === 401 && !isAuthCall) {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(USER_KEY);
      if (window.location.pathname !== '/login') {
        window.location.assign('/login');
      }
    }
    return Promise.reject(error);
  },
);

export default client;
