import { describe, expect, it } from 'vitest';

import { jsonResponse, mockFetch } from '../test/fetchMocks';
import { ApiError, apiRequest, invalidFieldsOf } from './httpClient';

describe('apiRequest', () => {
  it('sends JSON bodies and the bearer token to the API', async () => {
    const fetchMock = mockFetch(jsonResponse(201, { id: 1 }));

    const response = await apiRequest('/things', {
      method: 'POST',
      body: { name: 'x' },
      accessToken: 'token-1',
    });

    expect(response).toEqual({ status: 201, body: { id: 1 } });
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe('/api/things');
    expect(init?.method).toBe('POST');
    expect(init?.body).toBe('{"name":"x"}');
    expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer token-1');
    expect(new Headers(init?.headers).get('Content-Type')).toBe('application/json');
  });

  it('sends no Authorization header without a token', async () => {
    const fetchMock = mockFetch(jsonResponse(200, {}));

    await apiRequest('/things');

    const init = fetchMock.mock.calls[0]?.[1];
    expect(new Headers(init?.headers).has('Authorization')).toBe(false);
    expect(init?.body).toBeUndefined();
  });

  it('reports network failures as an ApiError without status', async () => {
    mockFetch(new TypeError('Failed to fetch'));

    await expect(apiRequest('/things')).rejects.toMatchObject({
      name: 'ApiError',
      status: null,
    });
  });
});

describe('invalidFieldsOf', () => {
  it('lists the body fields named by a validation error response', () => {
    const body = {
      detail: [
        { loc: ['body', 'email'], msg: 'Enter a valid email address.', type: 'email_invalid' },
        { loc: ['body', 'password'], msg: 'Too short', type: 'string_too_short' },
        { loc: ['body', 'password'], msg: 'Other', type: 'other' },
        { loc: ['query', 'page'], msg: 'Bad', type: 'int_parsing' },
      ],
    };

    expect(invalidFieldsOf(body)).toEqual(['email', 'password']);
  });

  it.each([null, {}, { detail: 'Not found' }, { detail: [{ loc: 'body' }] }])(
    'returns no fields for %j',
    (body) => {
      expect(invalidFieldsOf(body)).toEqual([]);
    },
  );
});

describe('ApiError', () => {
  it('defaults to no invalid fields', () => {
    expect(new ApiError('Failed', 500).invalidFields).toEqual([]);
  });
});
