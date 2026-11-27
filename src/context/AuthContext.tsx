import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { UserProfile } from '../types/pulseora.ts';

interface AuthContextValue {
  user: UserProfile | null;
  token: string | null;
  loading: boolean;
  error: string | null;
  login: (email: string, password: string) => Promise<boolean>;
  demoLogin: (email?: string) => Promise<boolean>;
  register: (input: { name: string; email: string; password: string; role: 'patient' | 'caregiver' | 'doctor'; city?: string }) => Promise<boolean>;
  logout: () => void;
  apiFetch: <T>(url: string, init?: RequestInit) => Promise<T>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // Session token kept strictly in JS memory (never persisted in localStorage/sessionStorage)
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const login = useCallback(async (email: string, password: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Sign-in failed.');
        return false;
      }
      setToken(data.token);
      setUser(data.user);
      return true;
    } catch {
      setError('Unable to reach server. Check your connection.');
      return false;
    } finally {
      setLoading(false);
    }
  }, []);

  const demoLogin = useCallback(async (email = 'ananya@pulseora.in') => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/auth/demo-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Demo sign-in failed.');
        return false;
      }
      setToken(data.token);
      setUser(data.user);
      return true;
    } catch {
      setError('Unable to reach server.');
      return false;
    } finally {
      setLoading(false);
    }
  }, []);

  const register = useCallback(
    async (input: { name: string; email: string; password: string; role: 'patient' | 'caregiver' | 'doctor'; city?: string }) => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch('/api/auth/register', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(input),
        });
        const data = await res.json();
        if (!res.ok) {
          setError(data.error || 'Registration failed.');
          return false;
        }
        setToken(data.token);
        setUser(data.user);
        return true;
      } catch {
        setError('Unable to reach server.');
        return false;
      } finally {
        setLoading(false);
      }
    },
    []
  );

  const logout = useCallback(() => {
    setToken(null);
    setUser(null);
    setError(null);
  }, []);

  const apiFetch = useCallback(
    async <T,>(url: string, init: RequestInit = {}): Promise<T> => {
      const headers = new Headers(init.headers);
      if (token) {
        headers.set('Authorization', `Bearer ${token}`);
      }
      if (init.body && !headers.has('Content-Type')) {
        headers.set('Content-Type', 'application/json');
      }
      const res = await fetch(url, { ...init, headers });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || `Request failed (${res.status})`);
      }
      return data as T;
    },
    [token]
  );

  // Support ?autostart=1 for automated flows or immediate demo workspace entry
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1' && !token) {
      void demoLogin('ananya@pulseora.in');
    }
  }, [demoLogin, token]);

  return (
    <AuthContext.Provider value={{ user, token, loading, error, login, demoLogin, register, logout, apiFetch }}>
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
