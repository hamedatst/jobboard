import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import {
  clearStoredAccessToken,
  fetchCurrentUser,
  loginUser,
  readStoredAccessToken,
  registerUser,
  writeStoredAccessToken,
} from "../api/auth";
import { ApiClientError } from "../api/client";
import { AuthContext, type AuthContextValue } from "./auth-context";
import type {
  AuthSessionStatus,
  LoginPayload,
  RegisterPayload,
  User,
} from "../types/auth";

export function AuthProvider({ children }: { children: ReactNode }) {
  const initialToken = readStoredAccessToken();
  const [status, setStatus] = useState<AuthSessionStatus>(
    initialToken ? "loading" : "unauthenticated",
  );
  const [user, setUser] = useState<User | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(initialToken);
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);

  useEffect(() => {
    const token = readStoredAccessToken();
    if (!token) {
      setStatus("unauthenticated");
      setUser(null);
      setAccessToken(null);
      return;
    }

    const controller = new AbortController();
    setStatus("loading");

    fetchCurrentUser(token, controller.signal)
      .then((currentUser) => {
        if (controller.signal.aborted) {
          return;
        }
        setAccessToken(token);
        setUser(currentUser);
        setStatus("authenticated");
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") {
          return;
        }
        clearStoredAccessToken();
        setAccessToken(null);
        setUser(null);
        setStatus("unauthenticated");
        if (error instanceof ApiClientError && error.statusCode === 401) {
          setSessionNotice("Your previous session expired. Please log in again.");
        }
      });

    return () => {
      controller.abort();
    };
  }, []);

  const clearSessionNotice = useCallback(() => {
    setSessionNotice(null);
  }, []);

  const register = useCallback(async (payload: RegisterPayload): Promise<User> => {
    return registerUser(payload);
  }, []);

  const login = useCallback(async (payload: LoginPayload): Promise<User> => {
    const tokenResponse = await loginUser(payload);
    writeStoredAccessToken(tokenResponse.access_token);
    setAccessToken(tokenResponse.access_token);
    setUser(tokenResponse.user);
    setSessionNotice(null);
    setStatus("authenticated");
    return tokenResponse.user;
  }, []);

  const logout = useCallback(() => {
    clearStoredAccessToken();
    setAccessToken(null);
    setUser(null);
    setSessionNotice("You have been logged out.");
    setStatus("unauthenticated");
  }, []);

  const refreshCurrentUser = useCallback(async (): Promise<User | null> => {
    const token = accessToken ?? readStoredAccessToken();
    if (!token) {
      logout();
      return null;
    }
    try {
      const currentUser = await fetchCurrentUser(token);
      setAccessToken(token);
      setUser(currentUser);
      setStatus("authenticated");
      return currentUser;
    } catch (error) {
      if (error instanceof ApiClientError && error.statusCode === 401) {
        clearStoredAccessToken();
        setAccessToken(null);
        setUser(null);
        setStatus("unauthenticated");
        setSessionNotice("Your session is no longer valid. Please log in again.");
        return null;
      }
      throw error;
    }
  }, [accessToken, logout]);

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      user,
      accessToken,
      sessionNotice,
      clearSessionNotice,
      register,
      login,
      refreshCurrentUser,
      logout,
    }),
    [
      status,
      user,
      accessToken,
      sessionNotice,
      clearSessionNotice,
      register,
      login,
      refreshCurrentUser,
      logout,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
