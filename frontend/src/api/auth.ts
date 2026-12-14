import { apiRequest } from "./client";
import type { LoginRequest, LoginResponse, RegisterRequest, User } from "../types/auth";

export async function registerAccount(payload: RegisterRequest): Promise<User> {
  return apiRequest<User>("/api/auth/register", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function loginAccount(payload: LoginRequest): Promise<LoginResponse> {
  return apiRequest<LoginResponse>("/api/auth/login", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function fetchCurrentUser(token: string, signal?: AbortSignal): Promise<User> {
  return apiRequest<User>("/api/auth/me", {
    method: "GET",
    token,
    signal,
  });
}
