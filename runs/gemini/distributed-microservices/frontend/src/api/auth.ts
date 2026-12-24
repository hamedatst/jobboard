import { requestJson } from './client';
import type { LoginPayload, LoginResponse, RegisterPayload, UserProfile } from '../types/auth';

export async function registerUser(payload: RegisterPayload): Promise<UserProfile> {
  const { data } = await requestJson<UserProfile>('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return data;
}

export async function loginUser(payload: LoginPayload): Promise<LoginResponse> {
  const { data } = await requestJson<LoginResponse>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return data;
}

export async function fetchCurrentUser(
  token: string,
  signal?: AbortSignal,
): Promise<UserProfile> {
  const { data } = await requestJson<UserProfile>('/api/auth/me', {
    method: 'GET',
    token,
    signal,
  });
  return data;
}
