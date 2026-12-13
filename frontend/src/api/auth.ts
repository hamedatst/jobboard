import type { AccessToken, Credentials, Registration, User, UserRole } from '../types/auth';
import { requestJson } from './client';

interface AccessTokenPayload {
  access_token: string;
  token_type: string;
  expires_in: number;
}

function isUserRole(value: unknown): value is UserRole {
  return value === 'Candidate' || value === 'Employer';
}

function isUser(body: unknown): body is User {
  return (
    typeof body === 'object' &&
    body !== null &&
    'id' in body &&
    'email' in body &&
    'role' in body &&
    typeof body.id === 'number' &&
    typeof body.email === 'string' &&
    isUserRole(body.role)
  );
}

function isAccessTokenPayload(body: unknown): body is AccessTokenPayload {
  return (
    typeof body === 'object' &&
    body !== null &&
    'access_token' in body &&
    'token_type' in body &&
    'expires_in' in body &&
    typeof body.access_token === 'string' &&
    body.access_token.length > 0 &&
    typeof body.token_type === 'string' &&
    body.token_type.toLowerCase() === 'bearer' &&
    typeof body.expires_in === 'number' &&
    body.expires_in > 0
  );
}

/** Copies only the documented user fields, ignoring any additional response fields. */
function toUser({ id, email, role }: User): User {
  return { id, email, role };
}

/** `POST /api/auth/register`: creates an account (HTTP 201) without logging in. */
export async function registerAccount(
  { email, password, role }: Registration,
  signal?: AbortSignal,
): Promise<User> {
  const user = await requestJson('/api/auth/register', isUser, {
    method: 'POST',
    json: { email, password, role },
    signal,
  });
  return toUser(user);
}

/** `POST /api/auth/login`: exchanges credentials for an access token. */
export async function requestAccessToken(
  { email, password }: Credentials,
  signal?: AbortSignal,
): Promise<AccessToken> {
  const payload = await requestJson('/api/auth/login', isAccessTokenPayload, {
    method: 'POST',
    json: { email, password },
    signal,
  });
  return { accessToken: payload.access_token, expiresInSeconds: payload.expires_in };
}

/** `GET /api/auth/me`: the user identified by the access token. */
export async function fetchCurrentUser(accessToken: string, signal?: AbortSignal): Promise<User> {
  const user = await requestJson('/api/auth/me', isUser, { accessToken, signal });
  return toUser(user);
}
