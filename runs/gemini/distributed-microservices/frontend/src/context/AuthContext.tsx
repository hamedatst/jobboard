import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { fetchCurrentUser, loginUser, registerUser } from '../api/auth';
import { ApiError } from '../api/client';
import type { LoginPayload, RegisterPayload, UserProfile } from '../types/auth';

export const ACCESS_TOKEN_STORAGE_KEY = 'jobboard_access_token';

interface AuthContextValue {
  user: UserProfile | null;
  token: string | null;
  isAuthenticated: boolean;
  isInitializing: boolean;
  statusNotice: string | null;
  clearStatusNotice: () => void;
  login: (payload: LoginPayload) => Promise<UserProfile>;
  register: (payload: RegisterPayload) => Promise<UserProfile>;
  refreshUser: () => Promise<UserProfile | null>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function readStoredToken(): string | null {
  try {
    return window.localStorage.getItem(ACCESS_TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

function writeStoredToken(token: string | null): void {
  try {
    if (token) {
      window.localStorage.setItem(ACCESS_TOKEN_STORAGE_KEY, token);
    } else {
      window.localStorage.removeItem(ACCESS_TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignore storage unavailability in restricted environments.
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState<string | null>(() => readStoredToken());
  const [user, setUser] = useState<UserProfile | null>(null);
  const [isInitializing, setIsInitializing] = useState<boolean>(() => readStoredToken() !== null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const skipHydrateTokenRef = useRef<string | null>(null);

  useEffect(() => {
    if (!token) {
      setUser(null);
      setIsInitializing(false);
      return;
    }

    if (skipHydrateTokenRef.current === token) {
      skipHydrateTokenRef.current = null;
      setIsInitializing(false);
      return;
    }

    const controller = new AbortController();
    let active = true;

    async function hydrateSession() {
      setIsInitializing(true);
      try {
        const profile = await fetchCurrentUser(token as string, controller.signal);
        if (active) {
          setUser(profile);
        }
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') {
          return;
        }
        if (active) {
          if (error instanceof ApiError && error.status === 401) {
            writeStoredToken(null);
            setToken(null);
            setUser(null);
          } else {
            setUser(null);
          }
        }
      } finally {
        if (active) {
          setIsInitializing(false);
        }
      }
    }

    void hydrateSession();
    return () => {
      active = false;
      controller.abort();
    };
  }, [token]);

  const clearStatusNotice = useCallback(() => {
    setStatusNotice(null);
  }, []);

  const login = useCallback(async (payload: LoginPayload): Promise<UserProfile> => {
    const response = await loginUser(payload);
    skipHydrateTokenRef.current = response.access_token;
    writeStoredToken(response.access_token);
    setStatusNotice(null);
    setToken(response.access_token);
    setUser(response.user);
    setIsInitializing(false);
    return response.user;
  }, []);

  const register = useCallback(async (payload: RegisterPayload): Promise<UserProfile> => {
    return registerUser(payload);
  }, []);

  const refreshUser = useCallback(async (): Promise<UserProfile | null> => {
    if (!token) {
      return null;
    }
    try {
      const profile = await fetchCurrentUser(token);
      setUser(profile);
      return profile;
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        writeStoredToken(null);
        setToken(null);
        setUser(null);
      }
      throw error;
    }
  }, [token]);

  const logout = useCallback(() => {
    // Client-side logout per SRS: clears local token and authenticated UI state.
    skipHydrateTokenRef.current = null;
    writeStoredToken(null);
    setToken(null);
    setUser(null);
    setIsInitializing(false);
    setStatusNotice('You have been signed out.');
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      token,
      isAuthenticated: Boolean(token && user),
      isInitializing,
      statusNotice,
      clearStatusNotice,
      login,
      register,
      refreshUser,
      logout,
    }),
    [user, token, isInitializing, statusNotice, clearStatusNotice, login, register, refreshUser, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider.');
  }
  return ctx;
}
