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

export interface ApiCall {
  /** Parsed JSON request body, if any. */
  body: unknown;
  headers: Headers;
  /** Query string parameters of the request URL. */
  query: URLSearchParams;
}

/** Answers one API route; throwing simulates a network failure. */
export type ApiHandler = (call: ApiCall) => Response;

function requestUrl(input: RequestInfo | URL): URL {
  const href = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  return new URL(href, 'http://localhost');
}

/**
 * Replaces `fetch` with a router keyed by `"METHOD /api/path"` (without the query string),
 * so tests do not depend on the order in which components send requests. Unexpected requests
 * fail loudly.
 */
export function mockApi(routes: Partial<Record<string, ApiHandler>>) {
  const fetchMock = vi.fn<typeof fetch>((input, init) => {
    const method = init?.method ?? 'GET';
    const url = requestUrl(input);
    const handler = routes[`${method} ${url.pathname}`];
    if (!handler) {
      return Promise.reject(new Error(`Unexpected request: ${method} ${url.pathname}`));
    }
    try {
      const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined;
      return Promise.resolve(
        handler({ body, headers: new Headers(init?.headers), query: url.searchParams }),
      );
    } catch (error) {
      return Promise.reject(error instanceof Error ? error : new Error(String(error)));
    }
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

/** A request recorded by {@link mockApi}. */
export interface RecordedCall extends RequestInit {
  /** Query string parameters of the request URL. */
  query: URLSearchParams;
}

/** Requests sent to `"METHOD /api/path"` (any query string) so far. */
export function callsTo(fetchMock: ReturnType<typeof mockApi>, route: string): RecordedCall[] {
  const [method, path] = route.split(' ');
  return fetchMock.mock.calls.flatMap(([input, init]) => {
    const url = requestUrl(input);
    return url.pathname === path && (init?.method ?? 'GET') === method
      ? [{ ...init, query: url.searchParams }]
      : [];
  });
}

/** The JSON body a request was sent with. */
export function jsonBody(init: RequestInit | undefined): unknown {
  return typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined;
}
