import { createContext, useContext, useEffect, useState } from 'react';
import { api } from './api.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(undefined); // undefined = loading

  useEffect(() => {
    api.me()
      .then((d) => setUser(d.user))
      .catch(() => setUser(null));
  }, []);

  const value = {
    user: user || null,
    loading: user === undefined,
    setUser,
    async loginOwner(email, password) {
      const d = await api.ownerLogin(email, password);
      setUser(d.user);
      return d.user;
    },
    async loginCustomer(mobile, password) {
      const d = await api.customerLogin(mobile, password);
      setUser(d.user);
      return d.user;
    },
    async logout() {
      try { await api.logout(); } catch { /* ignore */ }
      setUser(null);
    },
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}
