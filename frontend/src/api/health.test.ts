import { describe, expect, it, vi } from 'vitest';

import { jsonResponse } from '../test/fakeBackend';
import { fetchServiceHealth } from './health';

function stubFetch(respond: () => Response) {
  const fetchMock = vi.fn<typeof fetch>(() => Promise.resolve().then(respond));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

describe('fetchServiceHealth', () => {
  it('reports backend and database as available for HTTP 200', async () => {
    const fetchMock = stubFetch(() => jsonResponse(200, { status: 'ok', database: 'ok' }));

    await expect(fetchServiceHealth()).resolves.toEqual({
      backend: 'available',
      database: 'available',
    });
    const [url, init] = fetchMock.mock.lastCall ?? [];
    expect(url).toBe('/api/health');
    expect(init?.method).toBe('GET');
  });

  it('reports an unavailable database for HTTP 503 with a health report', async () => {
    stubFetch(() => jsonResponse(503, { status: 'unavailable', database: 'unavailable' }));

    await expect(fetchServiceHealth()).resolves.toEqual({
      backend: 'available',
      database: 'unavailable',
    });
  });

  it.each([
    ['the network fails', () => Promise.reject(new TypeError('Failed to fetch'))],
    [
      'the proxy cannot reach the backend (502)',
      () => new Response('<html>Bad Gateway</html>', { status: 502 }),
    ],
    ['the proxy times out (504)', () => new Response('Gateway Timeout', { status: 504 })],
    [
      'the backend fails without a report (500)',
      () => jsonResponse(500, { detail: 'Internal error' }),
    ],
  ])('reports an unavailable backend when %s', async (_case, respond) => {
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(() => Promise.resolve().then(respond)),
    );

    await expect(fetchServiceHealth()).resolves.toEqual({
      backend: 'unavailable',
      database: 'unknown',
    });
  });

  it('reports an unknown status for unexpected responses', async () => {
    stubFetch(() => new Response('<html>Not Found</html>', { status: 404 }));

    await expect(fetchServiceHealth()).resolves.toEqual({
      backend: 'unknown',
      database: 'unknown',
    });
  });

  it('rejects only when the check is aborted', async () => {
    const abortError = new DOMException('The operation was aborted.', 'AbortError');
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(() => Promise.reject(abortError)),
    );
    const controller = new AbortController();
    controller.abort();

    await expect(fetchServiceHealth(controller.signal)).rejects.toBe(abortError);
  });
});
