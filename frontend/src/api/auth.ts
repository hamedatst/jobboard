import { ROLES, type Role, type User } from '../types/user';
import { apiRequest } from './client';
import { asObject, readNumber, readOneOf, readString } from './decode';

export interface Credentials {
  email: string;
  password: string;
}

export interface Registration extends Credentials {
  role: Role;
}

export interface AccessToken {
  accessToken: string;
  /** Lifetime in seconds. */
  expiresIn: number;
}

function decodeUser(data: unknown): User {
  const object = asObject(data);
  return {
    id: readNumber(object, 'id'),
    email: readString(object, 'email'),
    role: readOneOf(object, 'role', ROLES),
    createdAt: readString(object, 'created_at'),
  };
}

function decodeAccessToken(data: unknown): AccessToken {
  const object = asObject(data);
  return {
    accessToken: readString(object, 'access_token'),
    expiresIn: readNumber(object, 'expires_in'),
  };
}

/** POST /api/auth/register — creates an account (does not log in). */
export function registerAccount(registration: Registration): Promise<User> {
  return apiRequest('/auth/register', decodeUser, { method: 'POST', body: registration });
}

/** POST /api/auth/login — exchanges credentials for an access token. */
export function requestAccessToken(credentials: Credentials): Promise<AccessToken> {
  return apiRequest('/auth/login', decodeAccessToken, { method: 'POST', body: credentials });
}

/** GET /api/auth/me — the account that owns the access token. */
export function fetchCurrentUser(accessToken: string, signal?: AbortSignal): Promise<User> {
  return apiRequest('/auth/me', decodeUser, { accessToken, signal });
}
