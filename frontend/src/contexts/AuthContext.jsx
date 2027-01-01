import { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { dbpulseApi } from '../services/dbpulseApi.js';
import { setStoredToken } from '../services/apiClient.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  const checkSession = useCallback(async () => {
    try {
      const data = await dbpulseApi.me();
      setUser(data?.user || null);
    } catch {
      setUser(null);
      setStoredToken('');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    checkSession();
  }, [checkSession]);

  const signIn = useCallback(async (email, password) => {
    const data = await dbpulseApi.login({ email, password });
    if (data?.token) setStoredToken(data.token);
    setUser(data?.user || null);
    return data;
  }, []);

  const signUp = useCallback(async (fullName, email, password) => {
    const data = await dbpulseApi.register({ full_name: fullName, email, password });
    if (data?.token) setStoredToken(data.token);
    setUser(data?.user || null);
    return data;
  }, []);

  const signInDemo = useCallback(async () => {
    const data = await dbpulseApi.demoLogin();
    if (data?.token) setStoredToken(data.token);
    setUser(data?.user || null);
    return data;
  }, []);

  const signOut = useCallback(async () => {
    try {
      await dbpulseApi.logout();
    } finally {
      setStoredToken('');
      setUser(null);
    }
  }, []);

  const updateUserLocal = useCallback((nextUser) => {
    setUser((prev) => (prev ? { ...prev, ...nextUser } : nextUser));
  }, []);

  return (
    <AuthContext.Provider value={{ user, loading, signIn, signUp, signInDemo, signOut, checkSession, updateUserLocal }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be inside AuthProvider');
  return ctx;
}
