import { describe, expect, it } from 'vitest';

import { installFakeBackend, jsonResponse } from '../test/fakeBackend';
import { fetchCurrentUser, registerAccount, requestAccessToken } from './auth';
import { ApiError, UNEXPECTED_ERROR_MESSAGE } from './client';

describe('account API', () => {
  it('registers an account and returns the user without credentials', async () => {
    const backend = installFakeBackend();

    const user = await registerAccount({
      email: 'ada@example.com',
      password: 'correct-horse-battery',
      role: 'Candidate',
    });

    expect(user).toEqual({
      id: 1,
      email: 'ada@example.com',
      role: 'Candidate',
      createdAt: '2026-12-24T10:00:00Z',
    });
    expect(backend.requestsTo('POST /api/auth/register')[0]?.body).toEqual({
      email: 'ada@example.com',
      password: 'correct-horse-battery',
      role: 'Candidate',
    });
  });

  it('exchanges credentials for an access token and its lifetime', async () => {
    const backend = installFakeBackend();
    backend.addAccount({ email: 'ada@example.com', role: 'Employer' });

    const token = await requestAccessToken({
      email: 'ada@example.com',
      password: 'correct-horse-battery',
    });

    expect(token).toEqual({ accessToken: expect.any(String) as unknown, expiresIn: 3600 });
  });

  it('looks up the current user with the bearer token', async () => {
    const backend = installFakeBackend();
    const account = backend.addAccount({ email: 'ada@example.com', role: 'Employer' });
    const accessToken = backend.issueToken(account);

    const user = await fetchCurrentUser(accessToken);

    expect(user.email).toBe('ada@example.com');
    expect(user.role).toBe('Employer');
    expect(backend.requestsTo('GET /api/auth/me')[0]?.authorization).toBe(`Bearer ${accessToken}`);
  });

  it('rejects user objects with an unknown role', async () => {
    const backend = installFakeBackend();
    backend.respondWith('GET /api/auth/me', () =>
      jsonResponse(200, { id: 1, email: 'a@example.com', role: 'Admin', created_at: 'x' }),
    );

    await expect(fetchCurrentUser('token')).rejects.toEqual(
      new ApiError(200, UNEXPECTED_ERROR_MESSAGE),
    );
  });
});
