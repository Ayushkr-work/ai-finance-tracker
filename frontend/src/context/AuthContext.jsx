import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import client, { TOKEN_KEY, USER_KEY } from '../api/client';

const AuthContext = createContext(null);

function readStoredUser() {
  try {
    return JSON.parse(localStorage.getItem(USER_KEY)) || null;
  } catch {
    return null;
  }
}

export function AuthProvider({ children }) {
  const [token, setToken] = useState(() => localStorage.getItem(TOKEN_KEY));
  const [user, setUser] = useState(readStoredUser);
  const [initialising, setInitialising] = useState(Boolean(localStorage.getItem(TOKEN_KEY)));

  const persist = useCallback((nextToken, nextUser) => {
    localStorage.setItem(TOKEN_KEY, nextToken);
    localStorage.setItem(USER_KEY, JSON.stringify(nextUser));
    setToken(nextToken);
    setUser(nextUser);
  }, []);

  const logout = useCallback(() => {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    setToken(null);
    setUser(null);
  }, []);

  // Validate a stored token on load and refresh the user profile.
  useEffect(() => {
    if (!token) {
      setInitialising(false);
      return;
    }
    let cancelled = false;
    client
      .get('/auth/me')
      .then(({ data }) => {
        if (cancelled) return;
        setUser(data.user);
        localStorage.setItem(USER_KEY, JSON.stringify(data.user));
      })
      .catch(() => {
        // 401 is handled by the client interceptor (clears + redirects).
        // For other failures keep the stored session so the UI still loads.
      })
      .finally(() => {
        if (!cancelled) setInitialising(false);
      });
    return () => {
      cancelled = true;
    };
    // Only on mount — login/register/demo set state directly.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const login = useCallback(
    async (email, password) => {
      const { data } = await client.post('/auth/login', { email, password });
      persist(data.token, data.user);
      return data.user;
    },
    [persist],
  );

  const register = useCallback(
    async (name, email, password) => {
      const { data } = await client.post('/auth/register', { name, email, password });
      persist(data.token, data.user);
      return data.user;
    },
    [persist],
  );

  const demoLogin = useCallback(async () => {
    const { data } = await client.post('/auth/demo', {});
    persist(data.token, data.user);
    return data.user;
  }, [persist]);

  return (
    <AuthContext.Provider
      value={{ token, user, initialising, isAuthenticated: Boolean(token), login, register, demoLogin, logout }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
