import { describe, expect, it } from 'vitest';
import { CANDIDATE, errorResponse, tokenResponse, userResponse } from '../test/auth';
import { jsonResponse, mockFetch, recordedRequest } from '../test/http';
import { fetchCurrentUser, registerAccount, requestAccessToken } from './auth';
import { ApiError, NetworkError, UnexpectedResponseError } from './client';

const REGISTRATION = {
  email: 'candidate@example.com',
  password: 'a-good-password',
  role: 'Candidate',
} as const;

describe('registerAccount', () => {
  it('posts the email, password, and role as JSON and returns the created user', async () => {
    const fetchMock = mockFetch(userResponse(CANDIDATE, 201));

    await expect(registerAccount(REGISTRATION)).resolves.toEqual(CANDIDATE);

    const request = recordedRequest(fetchMock, 0);
    expect(request).toMatchObject({ url: '/api/auth/register', method: 'POST' });
    expect(request.json).toEqual(REGISTRATION);
    expect(request.headers.get('Content-Type')).toBe('application/json');
    expect(request.headers.has('Authorization')).toBe(false);
  });

  it('ignores additional response fields', async () => {
    mockFetch(jsonResponse(201, { ...CANDIDATE, created_at: '2026-12-12T10:00:00Z' }));

    await expect(registerAccount(REGISTRATION)).resolves.toEqual(CANDIDATE);
  });

  it('rejects with the HTTP status for a duplicate email', async () => {
    mockFetch(errorResponse(409));

    await expect(registerAccount(REGISTRATION)).rejects.toMatchObject({ status: 409 });
  });

  it('reports which fields the API rejected as invalid', async () => {
    mockFetch(
      errorResponse(422, [
        { loc: ['body', 'email'], msg: 'Value error', type: 'value_error' },
        { loc: ['body', 'password'], msg: 'Too short', type: 'string_too_short' },
        { loc: ['query', 'page'], msg: 'Ignored', type: 'int_parsing' },
      ]),
    );

    const error: unknown = await registerAccount(REGISTRATION).catch((reason: unknown) => reason);

    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).invalidFields).toEqual(['email', 'password']);
  });

  it('rejects responses that are not a user object', async () => {
    mockFetch(jsonResponse(201, { id: '1', email: 'x@example.com', role: 'Admin' }));

    await expect(registerAccount(REGISTRATION)).rejects.toBeInstanceOf(UnexpectedResponseError);
  });
});

describe('requestAccessToken', () => {
  it('posts the credentials and returns the token with its lifetime', async () => {
    const fetchMock = mockFetch(tokenResponse('abc.def.ghi', 1800));

    await expect(
      requestAccessToken({ email: 'candidate@example.com', password: 'a-good-password' }),
    ).resolves.toEqual({ accessToken: 'abc.def.ghi', expiresInSeconds: 1800 });

    expect(recordedRequest(fetchMock, 0)).toMatchObject({
      url: '/api/auth/login',
      method: 'POST',
      json: { email: 'candidate@example.com', password: 'a-good-password' },
    });
  });

  it('rejects incorrect credentials with status 401', async () => {
    mockFetch(errorResponse(401, 'Incorrect email address or password.'));

    await expect(
      requestAccessToken({ email: 'candidate@example.com', password: 'wrong' }),
    ).rejects.toMatchObject({ name: 'ApiError', status: 401 });
  });

  it.each([
    { access_token: '', token_type: 'bearer', expires_in: 3600 },
    { access_token: 'abc', token_type: 'mac', expires_in: 3600 },
    { access_token: 'abc', token_type: 'bearer', expires_in: 0 },
    { access_token: 'abc', token_type: 'bearer' },
  ])('rejects a malformed token response %#', async (body) => {
    mockFetch(jsonResponse(200, body));

    await expect(
      requestAccessToken({ email: 'candidate@example.com', password: 'a-good-password' }),
    ).rejects.toBeInstanceOf(UnexpectedResponseError);
  });

  it('rejects with a NetworkError when the API is unreachable', async () => {
    mockFetch(new TypeError('Failed to fetch'));

    await expect(
      requestAccessToken({ email: 'candidate@example.com', password: 'a-good-password' }),
    ).rejects.toBeInstanceOf(NetworkError);
  });
});

describe('fetchCurrentUser', () => {
  it('sends the access token as a Bearer credential', async () => {
    const fetchMock = mockFetch(userResponse(CANDIDATE));

    await expect(fetchCurrentUser('abc.def.ghi')).resolves.toEqual(CANDIDATE);

    const request = recordedRequest(fetchMock, 0);
    expect(request).toMatchObject({ url: '/api/auth/me', method: 'GET', json: null });
    expect(request.headers.get('Authorization')).toBe('Bearer abc.def.ghi');
  });

  it('rejects an invalid or expired token with status 401', async () => {
    mockFetch(errorResponse(401));

    await expect(fetchCurrentUser('expired')).rejects.toMatchObject({ status: 401 });
  });
});
