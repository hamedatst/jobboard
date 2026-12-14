import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { fetchCurrentUser, loginAccount } from "../api/auth";
import { ApiError } from "../api/client";
import type { AuthStatus, LoginRequest, User } from "../types/auth";
import {
  clearStoredAccessToken,
  getStoredAccessToken,
  setStoredAccessToken,
} from "../utils/authStorage";
import { AuthContext, type AuthContextValue } from "./authContextValue";

export interface AuthProviderProps {
  children: ReactNode;
}

export function AuthProvider({ children }: AuthProviderProps) {
  const [token, setToken] = useState<string | null>(() => getStoredAccessToken());
  const [user, setUser] = useState<User | null>(null);
  const [status, setStatus] = useState<AuthStatus>(() =>
    getStoredAccessToken() ? "loading" : "unauthenticated"
  );
  const hydratedTokenRef = useRef<string | null>(null);

  useEffect(() => {
    if (!token) {
      hydratedTokenRef.current = null;
      setUser(null);
      setStatus("unauthenticated");
      return;
    }

    if (hydratedTokenRef.current === token) {
      return;
    }

    const controller = new AbortController();
    let isActive = true;

    async function hydrateUser(activeToken: string) {
      setStatus("loading");
      try {
        const currentUser = await fetchCurrentUser(activeToken, controller.signal);
        if (!isActive || controller.signal.aborted) {
          return;
        }
        hydratedTokenRef.current = activeToken;
        setUser(currentUser);
        setStatus("authenticated");
      } catch (error: unknown) {
        if (!isActive || controller.signal.aborted) {
          return;
        }
        if (error instanceof DOMException && error.name === "AbortError") {
          return;
        }
        hydratedTokenRef.current = null;
        clearStoredAccessToken();
        setToken(null);
        setUser(null);
        setStatus("unauthenticated");
      }
    }

    void hydrateUser(token);

    return () => {
      isActive = false;
      controller.abort();
    };
  }, [token]);

  const login = useCallback(async (credentials: LoginRequest): Promise<User> => {
    const response = await loginAccount(credentials);
    hydratedTokenRef.current = response.access_token;
    setStoredAccessToken(response.access_token);
    setToken(response.access_token);
    setUser(response.user);
    setStatus("authenticated");
    return response.user;
  }, []);

  const logout = useCallback(() => {
    hydratedTokenRef.current = null;
    clearStoredAccessToken();
    setToken(null);
    setUser(null);
    setStatus("unauthenticated");
  }, []);

  const refreshUser = useCallback(async (): Promise<User | null> => {
    const activeToken = token ?? getStoredAccessToken();
    if (!activeToken) {
      hydratedTokenRef.current = null;
      setUser(null);
      setStatus("unauthenticated");
      return null;
    }

    try {
      const currentUser = await fetchCurrentUser(activeToken);
      hydratedTokenRef.current = activeToken;
      setUser(currentUser);
      setStatus("authenticated");
      return currentUser;
    } catch (error: unknown) {
      if (error instanceof ApiError && error.status === 401) {
        hydratedTokenRef.current = null;
        clearStoredAccessToken();
        setToken(null);
        setUser(null);
        setStatus("unauthenticated");
        return null;
      }
      throw error;
    }
  }, [token]);

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      user,
      token,
      login,
      logout,
      refreshUser,
    }),
    [status, user, token, login, logout, refreshUser]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
