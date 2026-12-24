import { describe, expect, it } from 'vitest';

import { CANDIDATE, PASSWORD, loginResponse } from '../test/authFixtures';
import { jsonResponse, mockFetch, jsonBody } from '../test/fetchMocks';
import {
  DUPLICATE_EMAIL_MESSAGE,
  INVALID_CREDENTIALS_MESSAGE,
  fetchCurrentUser,
  logIn,
  registerAccount,
} from './authApi';
import { ApiError, NETWORK_ERROR_MESSAGE, SERVER_ERROR_MESSAGE } from './httpClient';

const REGISTRATION = { email: CANDIDATE.email, password: PASSWORD, role: CANDIDATE.role };

async function rejection(promise: Promise<unknown>): Promise<ApiError> {
  const error: unknown = await promise.then(
    () => null,
    (caught: unknown) => caught,
  );
  expect(error).toBeInstanceOf(ApiError);
  return error as ApiError;
}

describe('registerAccount', () => {
  it('posts the registration and returns the created user', async () => {
    const fetchMock = mockFetch(jsonResponse(201, CANDIDATE));

    await expect(registerAccount(REGISTRATION)).resolves.toEqual(CANDIDATE);
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe('/api/auth/register');
    expect(init?.method).toBe('POST');
    expect(jsonBody(init)).toEqual(REGISTRATION);
  });

  it('reports a duplicate email as an error on the email field', async () => {
    mockFetch(jsonResponse(409, { detail: 'exists' }));

    const error = await rejection(registerAccount(REGISTRATION));

    expect(error.status).toBe(409);
    expect(error.message).toBe(DUPLICATE_EMAIL_MESSAGE);
    expect(error.invalidFields).toEqual(['email']);
  });

  it('reports the fields rejected by server-side validation', async () => {
    mockFetch(
      jsonResponse(422, {
        detail: [{ loc: ['body', 'password'], msg: 'too short', type: 'string_too_short' }],
      }),
    );

    const error = await rejection(registerAccount(REGISTRATION));

    expect(error.status).toBe(422);
    expect(error.invalidFields).toEqual(['password']);
    expect(error.message).not.toContain('too short');
  });

  it('never exposes server error details', async () => {
    mockFetch(jsonResponse(503, { detail: 'connection refused at 10.0.0.3:5432' }));

    const error = await rejection(registerAccount(REGISTRATION));

    expect(error.message).toBe(SERVER_ERROR_MESSAGE);
  });
});

describe('logIn', () => {
  it('returns the access token, its lifetime and the user', async () => {
    mockFetch(loginResponse(CANDIDATE, 'token-1'));

    await expect(logIn({ email: CANDIDATE.email, password: PASSWORD })).resolves.toEqual({
      accessToken: 'token-1',
      expiresIn: 3600,
      user: CANDIDATE,
    });
  });

  it('reports wrong credentials with a neutral message', async () => {
    mockFetch(jsonResponse(401, { detail: 'Incorrect email or password.' }));

    const error = await rejection(logIn({ email: CANDIDATE.email, password: 'wrong' }));

    expect(error.status).toBe(401);
    expect(error.message).toBe(INVALID_CREDENTIALS_MESSAGE);
  });

  it('rejects malformed success responses', async () => {
    mockFetch(jsonResponse(200, { access_token: 'x', user: CANDIDATE }));

    const error = await rejection(logIn({ email: CANDIDATE.email, password: PASSWORD }));

    expect(error.message).toBe(SERVER_ERROR_MESSAGE);
  });

  it('reports network failures', async () => {
    mockFetch(new TypeError('Failed to fetch'));

    const error = await rejection(logIn({ email: CANDIDATE.email, password: PASSWORD }));

    expect(error.status).toBeNull();
    expect(error.message).toBe(NETWORK_ERROR_MESSAGE);
  });
});

describe('fetchCurrentUser', () => {
  it('sends the access token and returns the user', async () => {
    const fetchMock = mockFetch(jsonResponse(200, CANDIDATE));

    await expect(fetchCurrentUser('token-1')).resolves.toEqual(CANDIDATE);
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe('/api/auth/me');
    expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer token-1');
  });

  it('reports a rejected token with status 401', async () => {
    mockFetch(jsonResponse(401, { detail: 'Authentication required' }));

    const error = await rejection(fetchCurrentUser('expired'));

    expect(error.status).toBe(401);
  });

  it.each([
    { id: '1', email: 'a@example.com', role: 'Candidate' },
    { id: 1, email: 'a@example.com', role: 'Admin' },
    { id: 1, role: 'Candidate' },
  ])('rejects the malformed user %j', async (user) => {
    mockFetch(jsonResponse(200, user));

    await expect(fetchCurrentUser('token')).rejects.toBeInstanceOf(ApiError);
  });
});
