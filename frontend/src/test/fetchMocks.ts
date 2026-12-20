import { vi } from 'vitest';

import type { PlatformHealth } from '../types/health';

export function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

/** Replaces `fetch` with a mock that resolves each call with the next queued result. */
export function mockFetch(...results: (Response | Error)[]) {
  const fetchMock = vi.fn<typeof fetch>();
  for (const result of results) {
    if (result instanceof Error) {
      fetchMock.mockRejectedValueOnce(result);
    } else {
      fetchMock.mockResolvedValueOnce(result);
    }
  }
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

export const HEALTHY_PLATFORM: PlatformHealth = {
  status: 'ok',
  services: [
    { name: 'identity', status: 'ok', database: 'ok' },
    { name: 'jobs', status: 'ok', database: 'ok' },
    { name: 'applications', status: 'ok', database: 'ok' },
  ],
};

export const DEGRADED_PLATFORM: PlatformHealth = {
  status: 'unavailable',
  services: [
    { name: 'identity', status: 'ok', database: 'ok' },
    { name: 'jobs', status: 'unavailable', database: 'unavailable' },
    { name: 'applications', status: 'ok', database: 'ok' },
  ],
};
