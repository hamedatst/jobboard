import { vi } from 'vitest';

export function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

export function htmlResponse(status: number, html: string): Response {
  return new Response(html, { status, headers: { 'Content-Type': 'text/html' } });
}

/** A response, an error to reject with, or `'pending'` for a request that never settles. */
type FetchOutcome = Response | Error | DOMException | 'pending';

/**
 * Replaces global `fetch` with a mock that yields the given outcomes in order, e.g. to
 * observe loading states (`'pending'`) or connection failures (`new TypeError(...)`).
 */
export function mockFetch(...outcomes: FetchOutcome[]) {
  const fetchMock = vi.fn<typeof fetch>();
  for (const outcome of outcomes) {
    if (outcome === 'pending') {
      fetchMock.mockReturnValueOnce(new Promise<Response>(() => undefined));
    } else if (outcome instanceof Response) {
      fetchMock.mockResolvedValueOnce(outcome);
    } else {
      fetchMock.mockRejectedValueOnce(outcome);
    }
  }
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}
