import { describe, expect, it } from 'vitest';
import { htmlResponse, jsonResponse, mockFetch } from '../test/http';
import { NetworkError, sendApiRequest } from './client';

describe('sendApiRequest', () => {
  it('requests JSON and returns the status with the parsed body', async () => {
    const fetchMock = mockFetch(jsonResponse(200, { status: 'ok' }));

    const response = await sendApiRequest('/api/health');

    expect(response).toEqual({ status: 200, ok: true, body: { status: 'ok' } });
    const [url, init] = fetchMock.mock.lastCall ?? [];
    expect(url).toBe('/api/health');
    expect(new Headers(init?.headers).get('Accept')).toBe('application/json');
  });

  it('returns error responses instead of throwing', async () => {
    mockFetch(jsonResponse(503, { status: 'unavailable' }));

    await expect(sendApiRequest('/api/health')).resolves.toEqual({
      status: 503,
      ok: false,
      body: { status: 'unavailable' },
    });
  });

  it('returns a null body when the response is not JSON', async () => {
    mockFetch(htmlResponse(502, '<h1>Bad Gateway</h1>'));

    await expect(sendApiRequest('/api/health')).resolves.toMatchObject({
      status: 502,
      body: null,
    });
  });

  it('rejects with a NetworkError when the server cannot be reached', async () => {
    mockFetch(new TypeError('Failed to fetch'));

    await expect(sendApiRequest('/api/health')).rejects.toBeInstanceOf(NetworkError);
  });

  it('re-throws cancellation so callers can ignore superseded requests', async () => {
    mockFetch(new DOMException('The operation was aborted.', 'AbortError'));

    await expect(sendApiRequest('/api/health')).rejects.toMatchObject({ name: 'AbortError' });
  });
});
