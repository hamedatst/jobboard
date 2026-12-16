import { apiJsonRequest } from "./client";
import type { LoginPayload, RegisterPayload, TokenResponse, User } from "../types/auth";

export const AUTH_TOKEN_STORAGE_KEY = "jobboard_access_token";

export function readStoredAccessToken(): string | null {
  try {
    const token = window.localStorage.getItem(AUTH_TOKEN_STORAGE_KEY);
    return token && token.trim().length > 0 ? token : null;
  } catch {
    return null;
  }
}

export function writeStoredAccessToken(token: string): void {
  try {
    window.localStorage.setItem(AUTH_TOKEN_STORAGE_KEY, token);
  } catch {
    // Ignore storage quota or private-mode errors gracefully
  }
}

export function clearStoredAccessToken(): void {
  try {
    window.localStorage.removeItem(AUTH_TOKEN_STORAGE_KEY);
  } catch {
    // Ignore storage errors gracefully
  }
}

export function registerUser(payload: RegisterPayload, signal?: AbortSignal): Promise<User> {
  return apiJsonRequest<User>("/auth/register", {
    method: "POST",
    body: payload,
    signal,
  });
}

export function loginUser(payload: LoginPayload, signal?: AbortSignal): Promise<TokenResponse> {
  return apiJsonRequest<TokenResponse>("/auth/login", {
    method: "POST",
    body: payload,
    signal,
  });
}

export function fetchCurrentUser(accessToken: string, signal?: AbortSignal): Promise<User> {
  return apiJsonRequest<User>("/auth/me", {
    method: "GET",
    accessToken,
    signal,
  });
}
