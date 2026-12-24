import { describe, expect, it } from 'vitest';

import { DEGRADED_PLATFORM, HEALTHY_PLATFORM, jsonResponse, mockFetch } from '../test/fetchMocks';
import { fetchPlatformHealth, parsePlatformHealth } from './healthApi';
import { ApiError } from './httpClient';

describe('fetchPlatformHealth', () => {
  it('requests the gateway health endpoint and returns a healthy report', async () => {
    const fetchMock = mockFetch(jsonResponse(200, { ...HEALTHY_PLATFORM, gateway: 'ok' }));

    await expect(fetchPlatformHealth()).resolves.toEqual(HEALTHY_PLATFORM);
    expect(fetchMock).toHaveBeenCalledWith('/api/health', expect.anything());
  });

  it('treats 503 as a degraded report rather than an error', async () => {
    mockFetch(jsonResponse(503, DEGRADED_PLATFORM));

    await expect(fetchPlatformHealth()).resolves.toEqual(DEGRADED_PLATFORM);
  });

  it('raises an ApiError without status when the network fails', async () => {
    mockFetch(new TypeError('Failed to fetch'));

    const error: unknown = await fetchPlatformHealth().catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).status).toBeNull();
  });

  it('rejects unexpected responses such as an HTML proxy error page', async () => {
    mockFetch(new Response('<html>Bad gateway</html>', { status: 502 }));

    await expect(fetchPlatformHealth()).rejects.toMatchObject({ status: 502 });
  });
});

describe('parsePlatformHealth', () => {
  it.each([
    null,
    'ok',
    { status: 'ok' },
    { status: 'fine', services: [] },
    { status: 'ok', services: [{ name: 'jobs', status: 'ok' }] },
    { status: 'ok', services: [{ name: 'jobs', status: 'ok', database: 'maybe' }] },
  ])('rejects malformed payload %j', (payload) => {
    expect(parsePlatformHealth(payload)).toBeNull();
  });
});
