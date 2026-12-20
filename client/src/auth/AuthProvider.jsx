import { useCallback, useEffect, useMemo, useState } from 'react';
import { AuthContext } from './AuthContext.js';
import { tokenStore } from './tokenStore.js';
import { api } from '../api/client.js';

export default function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  // Only "loading" if we have a token to check with the server
  const [loading, setLoading] = useState(() => Boolean(tokenStore.getAccess()));

  // On first load: ask the server who this token belongs to
  useEffect(() => {
    if (!tokenStore.getAccess()) return;
    let ignore = false;

    api
      .get('/api/auth/me')
      .then(({ user }) => {
        if (!ignore) setUser(user);
      })
      .catch(() => {
        if (!ignore) tokenStore.clear();
      })
      .finally(() => {
        if (!ignore) setLoading(false);
      });

    return () => {
      ignore = true;
    };
  }, []);

  // The API helper tells us when the refresh token failed too
  useEffect(() => {
    const onExpired = () => setUser(null);
    window.addEventListener('auth:expired', onExpired);
    return () => window.removeEventListener('auth:expired', onExpired);
  }, []);

  const login = useCallback(async (email, password) => {
    const data = await api.post('/api/auth/login', { email, password }, { auth: false });
    tokenStore.setTokens(data);
    setUser(data.user);
  }, []);

  const signup = useCallback(
    async (name, email, password) => {
      await api.post('/api/auth/signup', { name, email, password }, { auth: false });
      await login(email, password);
    },
    [login]
  );

  const logout = useCallback(() => {
    tokenStore.clear();
    setUser(null);
  }, []);

  const value = useMemo(
    () => ({ user, loading, login, signup, logout }),
    [user, loading, login, signup, logout]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
