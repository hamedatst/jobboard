import { describe, expect, it, vi } from 'vitest';

import { jsonResponse } from '../test/fakeBackend';
import {
  ApiError,
  NETWORK_ERROR_MESSAGE,
  SERVER_ERROR_MESSAGE,
  UNEXPECTED_ERROR_MESSAGE,
  VALIDATION_ERROR_MESSAGE,
  apiRequest,
  errorMessage,
} from './client';
import { asObject, readString } from './decode';

const decodeName = (data: unknown) => readString(asObject(data), 'name');

function stubFetch(respond: () => Response | Promise<Response>) {
  const fetchMock = vi.fn<typeof fetch>(() => Promise.resolve().then(respond));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

async function requestError(promise: Promise<unknown>): Promise<ApiError> {
  const error: unknown = await promise.then(
    () => null,
    (reason: unknown) => reason,
  );
  if (!(error instanceof ApiError)) {
    throw new Error('Expected the request to fail with an ApiError.');
  }
  return error;
}

describe('apiRequest', () => {
  it('sends a JSON body with the bearer token and decodes the response', async () => {
    const fetchMock = stubFetch(() => jsonResponse(200, { name: 'Ada' }));

    const name = await apiRequest('/things', decodeName, {
      method: 'POST',
      body: { email: 'ada@example.com' },
      accessToken: 'secret-token',
    });

    expect(name).toBe('Ada');
    const [url, init] = fetchMock.mock.lastCall ?? [];
    expect(url).toBe('/api/things');
    expect(init?.method).toBe('POST');
    expect(init?.body).toBe('{"email":"ada@example.com"}');
    const headers = new Headers(init?.headers);
    expect(headers.get('Authorization')).toBe('Bearer secret-token');
    expect(headers.get('Content-Type')).toBe('application/json');
    expect(headers.get('Accept')).toBe('application/json');
  });

  it('sends GET requests without a body or credentials by default', async () => {
    const fetchMock = stubFetch(() => jsonResponse(200, { name: 'Ada' }));

    await apiRequest('/things', decodeName);

    const init = fetchMock.mock.lastCall?.[1];
    expect(init?.method).toBe('GET');
    expect(init?.body).toBeUndefined();
    const headers = new Headers(init?.headers);
    expect(headers.has('Authorization')).toBe(false);
    expect(headers.has('Content-Type')).toBe(false);
  });

  it.each([
    [401, 'Incorrect email address or password.'],
    [403, 'You do not have permission to perform this action.'],
    [409, 'An account with this email address already exists.'],
  ])('uses the detail message of a %i response', async (status, detail) => {
    stubFetch(() => jsonResponse(status, { detail }));

    const error = await requestError(apiRequest('/things', decodeName));

    expect(error.status).toBe(status);
    expect(error.message).toBe(detail);
  });

  it('maps validation errors (422) to the fields named in their location', async () => {
    stubFetch(() =>
      jsonResponse(422, {
        detail: [
          { loc: ['body', 'email'], msg: 'Enter a valid email address.', type: 'value_error' },
          { loc: ['body', 'email'], msg: 'A second message is ignored.', type: 'value_error' },
          { loc: ['body', 'password'], msg: 'Too short.', type: 'string_too_short' },
          { loc: ['body'], msg: 'Invalid JSON.', type: 'json_invalid' },
          'not an error object',
        ],
      }),
    );

    const error = await requestError(apiRequest('/things', decodeName, { method: 'POST' }));

    expect(error.status).toBe(422);
    expect(error.message).toBe(VALIDATION_ERROR_MESSAGE);
    expect(error.fieldErrors).toEqual({
      email: 'Enter a valid email address.',
      password: 'Too short.',
    });
  });

  it.each([
    [
      'a JSON detail',
      500,
      () => jsonResponse(500, { detail: 'psycopg.OperationalError at db:5432' }),
    ],
    ['the database being unavailable', 503, () => jsonResponse(503, { detail: 'Unavailable' })],
    [
      'an HTML proxy error page',
      502,
      () => new Response('<html>Bad Gateway</html>', { status: 502 }),
    ],
  ])('shows a generic message for server errors with %s', async (_case, status, respond) => {
    stubFetch(respond);

    const error = await requestError(apiRequest('/things', decodeName));

    expect(error.status).toBe(status);
    expect(error.message).toBe(SERVER_ERROR_MESSAGE);
    expect(error.message).not.toMatch(/psycopg|db:5432|html/i);
  });

  it('uses a generic message for client errors without a readable detail', async () => {
    stubFetch(() => new Response('Not Found', { status: 404 }));

    const error = await requestError(apiRequest('/things', decodeName));

    expect(error.status).toBe(404);
    expect(error.message).toBe(UNEXPECTED_ERROR_MESSAGE);
  });

  it('reports an unreachable server with status 0', async () => {
    stubFetch(() => {
      throw new TypeError('Failed to fetch');
    });

    const error = await requestError(apiRequest('/things', decodeName));

    expect(error.status).toBe(0);
    expect(error.message).toBe(NETWORK_ERROR_MESSAGE);
  });

  it('rethrows aborts instead of reporting them as failures', async () => {
    const abortError = new DOMException('The operation was aborted.', 'AbortError');
    stubFetch(() => {
      throw abortError;
    });
    const controller = new AbortController();
    controller.abort();

    await expect(apiRequest('/things', decodeName, { signal: controller.signal })).rejects.toBe(
      abortError,
    );
  });

  it('rejects successful responses that do not match the expected shape', async () => {
    stubFetch(() => jsonResponse(200, { unexpected: true }));

    const error = await requestError(apiRequest('/things', decodeName));

    expect(error.message).toBe(UNEXPECTED_ERROR_MESSAGE);
  });
});

describe('errorMessage', () => {
  it('returns the message of API errors and a generic message otherwise', () => {
    expect(errorMessage(new ApiError(409, 'Already exists.'))).toBe('Already exists.');
    expect(errorMessage(new Error('TypeError: x is undefined'))).toBe(UNEXPECTED_ERROR_MESSAGE);
  });
});
