import {
  type Credentials,
  type LoginResult,
  type Registration,
  ROLES,
  type Role,
  type User,
} from '../types/auth';
import { isRecord } from '../utils/isRecord';
import {
  ApiError,
  type ApiResponse,
  SERVER_ERROR_MESSAGE,
  apiRequest,
  invalidFieldsOf,
} from './httpClient';

export const DUPLICATE_EMAIL_MESSAGE = 'An account with this email address already exists.';
export const INVALID_CREDENTIALS_MESSAGE = 'Incorrect email or password.';
export const SESSION_INVALID_MESSAGE = 'Your session is no longer valid. Please sign in again.';
const INVALID_INPUT_MESSAGE = 'Some details are missing or invalid. Check the highlighted fields.';

/** `POST /api/auth/register`: creates an account and returns the public user object. */
export async function registerAccount(registration: Registration): Promise<User> {
  const response = await apiRequest('/auth/register', { method: 'POST', body: registration });
  if (response.status === 201) {
    return expectUser(response.body, response.status);
  }
  if (response.status === 409) {
    throw new ApiError(DUPLICATE_EMAIL_MESSAGE, 409, { invalidFields: ['email'] });
  }
  throw failure(response);
}

/** `POST /api/auth/login`: exchanges credentials for an access token. */
export async function logIn(credentials: Credentials): Promise<LoginResult> {
  const response = await apiRequest('/auth/login', { method: 'POST', body: credentials });
  if (response.status === 200) {
    const result = parseLoginResult(response.body);
    if (result) {
      return result;
    }
  }
  if (response.status === 401) {
    throw new ApiError(INVALID_CREDENTIALS_MESSAGE, 401);
  }
  throw failure(response);
}

/** `GET /api/auth/me`: the account the access token belongs to. */
export async function fetchCurrentUser(accessToken: string, signal?: AbortSignal): Promise<User> {
  const response = await apiRequest('/auth/me', { accessToken, signal });
  if (response.status === 200) {
    return expectUser(response.body, response.status);
  }
  if (response.status === 401) {
    throw new ApiError(SESSION_INVALID_MESSAGE, 401);
  }
  throw failure(response);
}

export function parseUser(value: unknown): User | null {
  if (
    !isRecord(value) ||
    typeof value.id !== 'number' ||
    typeof value.email !== 'string' ||
    !isRole(value.role)
  ) {
    return null;
  }
  return { id: value.id, email: value.email, role: value.role };
}

export function isRole(value: unknown): value is Role {
  return ROLES.includes(value as Role);
}

function parseLoginResult(value: unknown): LoginResult | null {
  if (
    !isRecord(value) ||
    typeof value.access_token !== 'string' ||
    !value.access_token ||
    typeof value.expires_in !== 'number'
  ) {
    return null;
  }
  const user = parseUser(value.user);
  return user && { accessToken: value.access_token, expiresIn: value.expires_in, user };
}

function expectUser(body: unknown, status: number): User {
  const user = parseUser(body);
  if (!user) {
    throw new ApiError(SERVER_ERROR_MESSAGE, status);
  }
  return user;
}

/** Maps an unexpected or failed response to an error with a user-facing message. */
function failure({ status, body }: ApiResponse): ApiError {
  if (status === 422) {
    return new ApiError(INVALID_INPUT_MESSAGE, 422, { invalidFields: invalidFieldsOf(body) });
  }
  return new ApiError(SERVER_ERROR_MESSAGE, status);
}
