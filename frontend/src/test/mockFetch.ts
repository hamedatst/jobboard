export const HEALTHY_PLATFORM_PAYLOAD = {
  status: 'ok',
  services: {
    identity: { status: 'ok', database: 'ok' },
    jobs: { status: 'ok', database: 'ok' },
    applications: { status: 'ok', database: 'ok' },
  },
};

export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

export function createFetchRouter(
  handler: (url: string, init?: RequestInit) => Response | Promise<Response> | null,
) {
  return async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const matched = await handler(url, init);
    if (matched) {
      return matched;
    }
    if (url === '/api/health') {
      return jsonResponse(HEALTHY_PLATFORM_PAYLOAD, 200);
    }
    throw new Error(`Unexpected fetch in test: ${init?.method ?? 'GET'} ${url}`);
  };
}
