import { isRecord } from '../utils/isRecord';

/** Base path of the public API. Requests are same-origin and reach the API gateway. */
export const API_BASE_PATH = '/api';

interface ApiErrorOptions extends ErrorOptions {
  /** Request fields rejected by server-side validation (HTTP 422). */
  invalidFields?: readonly string[];
}

/**
 * A request that failed: no usable response (`status` is `null`) or an error status.
 * `message` is always safe to show to users.
 */
export class ApiError extends Error {
  readonly status: number | null;
  readonly invalidFields: readonly string[];

  constructor(message: string, status: number | null, options: ApiErrorOptions = {}) {
    super(message, options);
    this.name = 'ApiError';
    this.status = status;
    this.invalidFields = options.invalidFields ?? [];
  }
}

export interface ApiResponse {
  status: number;
  body: unknown;
}

/** Per-request options of the read endpoints: the signed-in user's token and cancellation. */
export interface RequestContext {
  /** Sent when the user is signed in; required by the protected endpoints. */
  accessToken?: string;
  signal?: AbortSignal;
}

export interface ApiRequestOptions {
  method?: 'GET' | 'POST' | 'PATCH';
  /** Serialised as JSON. */
  body?: unknown;
  /** Access token sent as `Authorization: Bearer <token>`. */
  accessToken?: string;
  signal?: AbortSignal;
}

export const NETWORK_ERROR_MESSAGE =
  'We couldn’t reach JobBoard. Check your connection and try again.';
export const SERVER_ERROR_MESSAGE =
  'Something went wrong on our side. Please try again in a moment.';
export const SESSION_INVALID_MESSAGE = 'Your session is no longer valid. Please sign in again.';
/** Shown with field-level messages when the API rejects a form (HTTP 422). */
export const INVALID_INPUT_MESSAGE =
  'Some details are missing or invalid. Check the highlighted fields.';

/**
 * Sends a request to the API and returns the status code with the parsed JSON body (or
 * `null`). Network failures raise {@link ApiError}; aborted requests re-throw the abort error.
 */
export async function apiRequest(
  path: string,
  { method = 'GET', body, accessToken, signal }: ApiRequestOptions = {},
): Promise<ApiResponse> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (accessToken) {
    headers.Authorization = `Bearer ${accessToken}`;
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE_PATH}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal,
    });
  } catch (error) {
    if (signal?.aborted) {
      throw error;
    }
    throw new ApiError(NETWORK_ERROR_MESSAGE, null, { cause: error });
  }
  return { status: response.status, body: await readJsonBody(response) };
}

/**
 * Lists the request-body fields named in a validation error response
 * (`{"detail": [{"loc": ["body", "email"], ...}]}`).
 */
export function invalidFieldsOf(body: unknown): string[] {
  if (!isRecord(body) || !Array.isArray(body.detail)) {
    return [];
  }
  const fields = new Set<string>();
  for (const error of body.detail) {
    if (isRecord(error) && Array.isArray(error.loc)) {
      const [source, field] = error.loc as unknown[];
      if (source === 'body' && typeof field === 'string') {
        fields.add(field);
      }
    }
  }
  return [...fields];
}

async function readJsonBody(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text) {
    return null;
  }
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

/** A message about a failed request that is safe to show to users. */
export function errorMessage(error: unknown): string {
  return error instanceof ApiError ? error.message : SERVER_ERROR_MESSAGE;
}
