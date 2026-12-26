import { apiRequest } from "./client";
import type { AuthUser, LoginPayload, LoginResponse, RegisterPayload } from "../types/auth";

export function registerAccount(payload: RegisterPayload): Promise<AuthUser> {
  return apiRequest<AuthUser>("/auth/register", {
    method: "POST",
    body: payload,
  });
}

export function loginAccount(payload: LoginPayload): Promise<LoginResponse> {
  return apiRequest<LoginResponse>("/auth/login", {
    method: "POST",
    body: payload,
  });
}

export function fetchCurrentUser(token: string, signal?: AbortSignal): Promise<AuthUser> {
  return apiRequest<AuthUser>("/auth/me", {
    method: "GET",
    token,
    signal,
  });
}
