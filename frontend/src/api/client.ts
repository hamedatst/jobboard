/**
 * Minimal HTTP client for the JobBoard API.
 *
 * Requests are always same-origin (`/api/...`): the Vite dev server and the nginx container
 * proxy them to the backend, so no API host needs to be configured in the browser.
 */

export type ApiPath = `/api/${string}`;

export interface ApiResponse {
  readonly status: number;
  readonly ok: boolean;
  /** Parsed JSON body, or `null` when the response has no JSON body. */
  readonly body: unknown;
}

/** Raised when no HTTP response was received (server down, offline, proxy failure). */
export class NetworkError extends Error {
  constructor(options?: ErrorOptions) {
    super('The server could not be reached.', options);
    this.name = 'NetworkError';
  }
}

function isAbortError(error: unknown): boolean {
  return (
    typeof error === 'object' && error !== null && 'name' in error && error.name === 'AbortError'
  );
}

async function readJsonBody(response: Response): Promise<unknown> {
  const contentType = response.headers.get('Content-Type') ?? '';
  if (!contentType.includes('application/json')) {
    return null;
  }
  try {
    return (await response.json()) as unknown;
  } catch {
    return null;
  }
}

/**
 * Sends a request and returns its status and parsed body. Rejects with `NetworkError` when
 * the server cannot be reached, and re-throws `AbortError` when the request is cancelled.
 */
export async function sendApiRequest(path: ApiPath, init: RequestInit = {}): Promise<ApiResponse> {
  const headers = new Headers(init.headers);
  headers.set('Accept', 'application/json');

  let response: Response;
  try {
    response = await fetch(path, { ...init, headers });
  } catch (error) {
    if (isAbortError(error)) {
      throw error;
    }
    throw new NetworkError({ cause: error });
  }

  return { status: response.status, ok: response.ok, body: await readJsonBody(response) };
}
