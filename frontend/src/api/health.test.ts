import { describe, expect, it } from 'vitest';
import { htmlResponse, jsonResponse, mockFetch } from '../test/http';
import type { ServiceHealth } from '../types/health';
import { fetchServiceHealth } from './health';

const UNREACHABLE: ServiceHealth = { api: 'unavailable', database: 'unknown' };

describe('fetchServiceHealth', () => {
  it.each<[string, Response, ServiceHealth]>([
    [
      'healthy backend (200)',
      jsonResponse(200, { status: 'ok', database: 'ok' }),
      { api: 'operational', database: 'operational' },
    ],
    [
      'database outage (503)',
      jsonResponse(503, { status: 'unavailable', database: 'unavailable' }),
      { api: 'operational', database: 'unavailable' },
    ],
    ['proxy error without the API (502)', htmlResponse(502, 'Bad Gateway'), UNREACHABLE],
    ['unexpected server error (500)', jsonResponse(500, { detail: 'error' }), UNREACHABLE],
    ['malformed health body', jsonResponse(200, { healthy: true }), UNREACHABLE],
  ])('maps %s', async (_scenario, response, expected) => {
    mockFetch(response);

    await expect(fetchServiceHealth()).resolves.toEqual(expected);
  });

  it('reports the API as unreachable when no response is received', async () => {
    mockFetch(new TypeError('Failed to fetch'));

    await expect(fetchServiceHealth()).resolves.toEqual(UNREACHABLE);
  });

  it('rejects only when the request is aborted', async () => {
    mockFetch(new DOMException('The operation was aborted.', 'AbortError'));

    await expect(fetchServiceHealth()).rejects.toMatchObject({ name: 'AbortError' });
  });
});
