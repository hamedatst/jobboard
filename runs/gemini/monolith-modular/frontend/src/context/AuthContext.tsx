import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";

import { fetchCurrentUser, loginAccount, registerAccount } from "../api/auth";
import { ApiError } from "../api/client";
import type { AuthUser, LoginPayload, RegisterPayload } from "../types/auth";
import { AuthContext } from "./authContextValue";
import type { AuthContextValue } from "./authContextValue";
import {
  clearStoredAccessToken,
  getStoredAccessToken,
  setStoredAccessToken,
} from "./authStorage";

interface AuthProviderProps {
  children: ReactNode;
}

export function AuthProvider({ children }: AuthProviderProps) {
  const [token, setToken] = useState<string | null>(() => getStoredAccessToken());
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(() => getStoredAccessToken() !== null);
  const justLoggedOutRef = useRef(false);

  const clearSession = useCallback(() => {
    clearStoredAccessToken();
    setToken(null);
    setUser(null);
  }, []);

  useEffect(() => {
    const initialToken = getStoredAccessToken();
    if (!initialToken) {
      setIsLoading(false);
      return;
    }

    const controller = new AbortController();
    setIsLoading(true);

    void fetchCurrentUser(initialToken, controller.signal)
      .then((currentUser) => {
        if (!controller.signal.aborted) {
          setToken(initialToken);
          setUser(currentUser);
        }
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") {
          return;
        }
        clearSession();
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      });

    return () => controller.abort();
  }, [clearSession]);

  const login = useCallback(async (payload: LoginPayload): Promise<AuthUser> => {
    justLoggedOutRef.current = false;
    const response = await loginAccount(payload);
    const issuedToken = response.access_token;
    setStoredAccessToken(issuedToken);

    try {
      const currentUser = await fetchCurrentUser(issuedToken);
      setToken(issuedToken);
      setUser(currentUser);
      return currentUser;
    } catch (error) {
      if (response.user && !(error instanceof ApiError && error.status === 401)) {
        setToken(issuedToken);
        setUser(response.user);
        return response.user;
      }
      clearStoredAccessToken();
      setToken(null);
      setUser(null);
      throw error;
    }
  }, []);

  const register = useCallback(async (payload: RegisterPayload): Promise<AuthUser> => {
    return registerAccount(payload);
  }, []);

  const logout = useCallback(() => {
    justLoggedOutRef.current = true;
    clearSession();
  }, [clearSession]);

  const consumeJustLoggedOut = useCallback(() => {
    const wasLoggedOut = justLoggedOutRef.current;
    justLoggedOutRef.current = false;
    return wasLoggedOut;
  }, []);

  const refreshUser = useCallback(async (): Promise<AuthUser | null> => {
    const activeToken = token ?? getStoredAccessToken();
    if (!activeToken) {
      clearSession();
      return null;
    }

    try {
      const currentUser = await fetchCurrentUser(activeToken);
      setToken(activeToken);
      setUser(currentUser);
      return currentUser;
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        clearSession();
      }
      throw error;
    }
  }, [clearSession, token]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      token,
      isLoading,
      isAuthenticated: Boolean(token && user),
      login,
      register,
      logout,
      consumeJustLoggedOut,
      refreshUser,
    }),
    [consumeJustLoggedOut, isLoading, login, logout, refreshUser, register, token, user],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
