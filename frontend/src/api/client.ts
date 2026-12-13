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

/** Raised for HTTP error responses (status 4xx or 5xx). */
export class ApiError extends Error {
  readonly status: number;
  /** Request-body fields the API reported as invalid (HTTP 422), e.g. `['email']`. */
  readonly invalidFields: readonly string[];

  constructor(status: number, body: unknown) {
    super(`The API responded with HTTP ${String(status)}.`);
    this.name = 'ApiError';
    this.status = status;
    this.invalidFields = status === 422 ? readInvalidFields(body) : [];
  }
}

/** Raised when a successful response does not have the documented shape. */
export class UnexpectedResponseError extends Error {
  constructor() {
    super('The API returned an unexpected response.');
    this.name = 'UnexpectedResponseError';
  }
}

export function isAbortError(error: unknown): boolean {
  return (
    typeof error === 'object' && error !== null && 'name' in error && error.name === 'AbortError'
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

/** Extracts body field names from FastAPI validation errors: `{detail: [{loc: ['body', 'email']}]}`. */
function readInvalidFields(body: unknown): string[] {
  if (!isRecord(body) || !Array.isArray(body.detail)) {
    return [];
  }
  const fields = new Set<string>();
  for (const item of body.detail as unknown[]) {
    if (isRecord(item) && Array.isArray(item.loc)) {
      const [source, field] = item.loc as unknown[];
      if (source === 'body' && typeof field === 'string') {
        fields.add(field);
      }
    }
  }
  return [...fields];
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

export interface JsonRequestOptions {
  method?: 'GET' | 'POST' | 'PATCH';
  /** Serialised as the JSON request body. */
  json?: unknown;
  /** Sent as `Authorization: Bearer <token>`. */
  accessToken?: string;
  signal?: AbortSignal;
}

/**
 * Sends a JSON request and returns the response body once it passes `isExpectedBody`.
 *
 * Rejects with `ApiError` for HTTP errors, `UnexpectedResponseError` for malformed bodies,
 * `NetworkError` when the server cannot be reached, and `AbortError` when cancelled.
 */
export async function requestJson<T>(
  path: ApiPath,
  isExpectedBody: (body: unknown) => body is T,
  { method = 'GET', json, accessToken, signal }: JsonRequestOptions = {},
): Promise<T> {
  const headers = new Headers();
  if (json !== undefined) {
    headers.set('Content-Type', 'application/json');
  }
  if (accessToken !== undefined) {
    headers.set('Authorization', `Bearer ${accessToken}`);
  }

  const response = await sendApiRequest(path, {
    method,
    headers,
    body: json === undefined ? null : JSON.stringify(json),
    signal: signal ?? null,
  });

  if (!response.ok) {
    throw new ApiError(response.status, response.body);
  }
  if (!isExpectedBody(response.body)) {
    throw new UnexpectedResponseError();
  }
  return response.body;
}
