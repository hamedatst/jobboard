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

/**
 * Replaces global `fetch` with a mock that answers by request path, for pages that send
 * several requests in no guaranteed order. Each path yields its outcomes in order.
 */
export function mockFetchByPath(outcomesByPath: Record<string, FetchOutcome[]>) {
  const remaining = new Map(
    Object.entries(outcomesByPath).map(([path, outcomes]) => [path, [...outcomes]]),
  );
  const fetchMock = vi.fn<typeof fetch>((input) => {
    const path =
      typeof input === 'string' ? input : input instanceof URL ? input.pathname : input.url;
    const outcome = remaining.get(path)?.shift();
    if (outcome === undefined) {
      return Promise.reject(new Error(`Unexpected request to ${path}.`));
    }
    if (outcome === 'pending') {
      return new Promise<Response>(() => undefined);
    }
    return outcome instanceof Response ? Promise.resolve(outcome) : Promise.reject(outcome);
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

export interface RecordedRequest {
  url: string;
  method: string;
  headers: Headers;
  /** The parsed JSON request body, or `null` without a body. */
  json: unknown;
}

/** The `index`-th request received by a `mockFetch` mock, in a form that is easy to assert. */
export function recordedRequest(
  fetchMock: ReturnType<typeof vi.fn<typeof fetch>>,
  index: number,
): RecordedRequest {
  const call = fetchMock.mock.calls[index];
  if (call === undefined) {
    throw new Error(`No request number ${String(index)} was sent.`);
  }
  const [input, init] = call;
  const body = init?.body;
  return {
    url: typeof input === 'string' ? input : input instanceof URL ? input.href : input.url,
    method: init?.method ?? 'GET',
    headers: new Headers(init?.headers),
    json: typeof body === 'string' ? (JSON.parse(body) as unknown) : null,
  };
}
