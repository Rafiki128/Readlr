import React, { createContext, useContext, useState, useCallback, useEffect, useRef } from 'react';
import { syncEvidenceQueue } from '../../hooks/evidenceRecords';
import { clearLearnerDeviceData } from '../../hooks/learnerDeviceData';
import { readAccountProfile, recoverConnection, RequestStatusError } from '../../hooks/connectionRecovery';
import { readLearnerCurriculumState } from '../../hooks/learnerCurriculumState';

// Must match CONSENT_VERSION in backend/src/modules/auth/auth.controller.ts.
export const CONSENT_VERSION = 'guardian-consent-v1';

export interface GuardianConsent {
  guardianConfirmed: boolean;
  consent: boolean;
}

export interface LogoutOptions {
  learnerId?: number | null;
  accountDeleted?: boolean;
}

// Sends queued evidence before logout; false means some attempts are still waiting.
async function flushEvidence(learnerId: number, token: string): Promise<boolean> {
  const attempt = async () => {
    for (let batch = 0; batch < 20; batch++) {
      if (!(await syncEvidenceQueue(learnerId, token)).remaining) return true;
    }
    return false;
  };
  const timeout = new Promise<boolean>(resolve => setTimeout(() => resolve(false), 5000));
  return Promise.race([attempt().catch(() => false), timeout]);
}

export interface User {
  id: number;
  email: string;
  role: 'learner' | 'teacher' | 'admin';
  name: string;
}

interface AuthContextType {
  user: User | null;
  token: string | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  freshLogin: boolean;
  reconnecting: boolean;
  retryProfile: () => void;
  expireSession: (expectedToken: string) => void;
  register: (email: string, password: string, confirmPassword: string, role: 'learner' | 'teacher', consent: GuardianConsent, adminInvitation?:string) => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  loginWithGoogle: () => void;
  loginWithFacebook: () => void;
  logout: (options?: LogoutOptions) => Promise<void>;
  error: string | null;
  clearError: () => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3000/api';

function isUser(value: unknown): value is User {
  const user = value as Partial<User> | null;
  return !!user && typeof user.id === 'number' && Number.isSafeInteger(user.id) && user.id > 0
    && typeof user.name === 'string' && typeof user.email === 'string'
    && (user.role === 'learner' || user.role === 'teacher' || user.role === 'admin');
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [freshLogin, setFreshLogin] = useState(false);
  const [token, setToken] = useState<string | null>(() => {
    return localStorage.getItem('auth_token');
  });
  const [isLoading, setIsLoading] = useState(() => Boolean(localStorage.getItem('auth_token')) || window.location.search.includes('token='));
  const [error, setError] = useState<string | null>(null);
  const [reconnecting, setReconnecting] = useState(false);
  const activeToken = useRef(token);
  const verifiedToken = useRef<string | null>(null);
  const recovery = useRef<ReturnType<typeof recoverConnection> | null>(null);

  const expireSession = useCallback((expectedToken: string) => {
    if (activeToken.current !== expectedToken) return;
    activeToken.current = null;
    verifiedToken.current = null;
    recovery.current?.stop();
    if (localStorage.getItem('auth_token') === expectedToken) localStorage.removeItem('auth_token');
    setToken(null);
    setUser(null);
    setFreshLogin(false);
    setReconnecting(false);
    setIsLoading(false);
  }, []);

  const verifyToken = useCallback((authToken: string) => {
    setIsLoading(true);
    const job = recoverConnection(async signal => {
      try {
        const data = await readAccountProfile('/auth/profile', authToken, signal) as { user?: unknown } | null;
        if (signal.aborted || activeToken.current !== authToken) return;
        if (!isUser(data?.user)) throw new Error('Invalid account profile');
        verifiedToken.current = authToken;
        setUser(data.user);
        setReconnecting(false);
        setIsLoading(false);
      } catch (err) {
        if (signal.aborted || activeToken.current !== authToken) return;
        if (err instanceof RequestStatusError && (err.status === 401 || err.status === 403)) {
          expireSession(authToken);
          return;
        }
        throw err;
      }
    }, () => setReconnecting(true));
    recovery.current = job;
    return () => job.stop();
  }, [expireSession]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const tokenFromUrl = params.get('token');
    const errorFromUrl = params.get('error');

    if (errorFromUrl) {
      setError(errorFromUrl);
      setIsLoading(false);
      params.delete('error');
      params.delete('token');
    } else if (tokenFromUrl) {
      setFreshLogin(Boolean(tokenFromUrl));
      activeToken.current = tokenFromUrl;
      localStorage.setItem('auth_token', tokenFromUrl);
      setToken(tokenFromUrl);
      params.delete('token');
    }
    if (tokenFromUrl || errorFromUrl) {
      const search = params.toString();
      window.history.replaceState({}, document.title, window.location.pathname + (search ? '?' + search : '') + window.location.hash);
      if (tokenFromUrl && !errorFromUrl && activeToken.current !== token) return;
    }
    if (token && verifiedToken.current !== token) return verifyToken(token);
  }, [token, verifyToken]);

  useEffect(() => {
    if (!token) return;
    const changed = (event: StorageEvent) => {
      if (event.key === 'auth_token' && event.newValue !== token) expireSession(token);
    };
    window.addEventListener('storage', changed);
    return () => window.removeEventListener('storage', changed);
  }, [token, expireSession]);

  const register = useCallback(
    async (
      email: string,
      password: string,
      confirmPassword: string,
      role: 'learner' | 'teacher',
      consent: GuardianConsent,
      adminInvitation?: string
    ) => {
      setIsLoading(true);
      setError(null);

      try {
        const response = await fetch(`${API_URL}/auth/register`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            email,
            password,
            confirmPassword,
            role,
            ...consent,
            consentVersion: CONSENT_VERSION,
            adminInvitation,
          }),
        });

        const data = await response.json();

        if (!response.ok) {
          throw new Error(data.message || 'Registration failed');
        }

        // Store token and user
        activeToken.current = verifiedToken.current = data.token;
        setReconnecting(false);
        setFreshLogin(true);
        localStorage.setItem('auth_token', data.token);
        setToken(data.token);
        setUser(data.user);
      } catch (err) {
        const errorMessage = err instanceof Error ? err.message : 'Registration failed';
        setError(errorMessage);
        throw err;
      } finally {
        setIsLoading(false);
      }
    },
    []
  );

  const login = useCallback(async (email: string, password: string) => {
    setIsLoading(true);
    setError(null);

    try {
      const response = await fetch(`${API_URL}/auth/login`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          email,
          password,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || 'Login failed');
      }

      // Store token and user
      activeToken.current = verifiedToken.current = data.token;
      setReconnecting(false);
      setFreshLogin(true);
      localStorage.setItem('auth_token', data.token);
      setToken(data.token);
      setUser(data.user);
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Login failed';
      setError(errorMessage);
      throw err;
    } finally {
      setIsLoading(false);
    }
  }, []);

  // OAuth Triggers: These redirect the browser to your backend to start the OAuth flow
  const loginWithGoogle = useCallback(() => {
    window.location.href = `${API_URL}/auth/google`;
  }, []);

  const loginWithFacebook = useCallback(() => {
    window.location.href = `${API_URL}/auth/facebook`;
  }, []);

  const logout = useCallback(async ({ learnerId = null, accountDeleted = false }: LogoutOptions = {}) => {
    const evidenceSafe = accountDeleted || !learnerId || !token || await flushEvidence(learnerId, token);
    try {
      const pending = !accountDeleted && !!learnerId && readLearnerCurriculumState(learnerId).pendingSync === true;
      clearLearnerDeviceData(localStorage, learnerId, user?.id ?? null, !evidenceSafe, pending);
    } catch { /* Logout must still finish if storage is blocked. */ }
    if (token) expireSession(token);
    setError(null);
  }, [token, user, expireSession]);

  const clearError = useCallback(() => {
    setError(null);
  }, []);

  const value: AuthContextType = {
    user,
    token,
    isLoading,
    isAuthenticated: !!user && !!token,
    freshLogin,
    reconnecting,
    retryProfile: () => recovery.current?.retry(),
    expireSession,
    register,
    login,
    loginWithGoogle,
    loginWithFacebook,
    logout,
    error,
    clearError,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = (): AuthContextType => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
