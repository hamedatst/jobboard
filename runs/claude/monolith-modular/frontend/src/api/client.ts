import { isJsonObject } from './decode';

/** All API routes are served under this path (proxied to the backend). */
export const API_BASE_PATH = '/api';

export const NETWORK_ERROR_MESSAGE =
  'We could not reach JobBoard. Check your internet connection and try again.';
export const SERVER_ERROR_MESSAGE =
  'JobBoard is temporarily unavailable. Please try again in a moment.';
export const VALIDATION_ERROR_MESSAGE =
  'Some details are not valid. Please check the highlighted fields.';
export const UNEXPECTED_ERROR_MESSAGE = 'Something went wrong. Please try again.';

/** Messages per request field, e.g. `{ email: 'Enter a valid email address.' }`. */
export type FieldErrors = Readonly<Partial<Record<string, string>>>;

/** A failed API request. `status` is 0 when the server could not be reached. */
export class ApiError extends Error {
  readonly status: number;
  readonly fieldErrors: FieldErrors;

  constructor(status: number, message: string, fieldErrors: FieldErrors = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.fieldErrors = fieldErrors;
  }
}

/** True if `error` is an API error with HTTP status `status`, e.g. 404. */
export function hasStatus(error: unknown, status: number): boolean {
  return error instanceof ApiError && error.status === status;
}

/** A user-facing message for any error thrown while calling the API. */
export function errorMessage(error: unknown): string {
  return error instanceof ApiError ? error.message : UNEXPECTED_ERROR_MESSAGE;
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH';
  body?: unknown;
  accessToken?: string;
  signal?: AbortSignal;
}

/** An HTTP response of the API, whatever its status. */
export interface ApiResponse {
  status: number;
  ok: boolean;
  /** The parsed JSON body; `null` if the body is empty or not JSON. */
  payload: unknown;
}

/**
 * Sends a JSON request to the API and returns the response without judging
 * its status. Throws {@link ApiError} with status 0 when the server cannot be
 * reached, and rethrows the error of an aborted request.
 */
export async function sendRequest(
  path: string,
  { method = 'GET', body, accessToken, signal }: RequestOptions = {},
): Promise<ApiResponse> {
  const headers = new Headers({ Accept: 'application/json' });
  if (body !== undefined) {
    headers.set('Content-Type', 'application/json');
  }
  if (accessToken) {
    headers.set('Authorization', `Bearer ${accessToken}`);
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
    throw new ApiError(0, NETWORK_ERROR_MESSAGE);
  }

  return { status: response.status, ok: response.ok, payload: await readPayload(response) };
}

/**
 * Sends a JSON request to the API and decodes a successful response with
 * `decode`. Throws {@link ApiError} with a user-facing message for every
 * failure, including error statuses.
 */
export async function apiRequest<T>(
  path: string,
  decode: (data: unknown) => T,
  options: RequestOptions = {},
): Promise<T> {
  const { status, ok, payload } = await sendRequest(path, options);
  if (!ok) {
    throw errorFromResponse(status, payload);
  }
  try {
    return decode(payload);
  } catch {
    throw new ApiError(status, UNEXPECTED_ERROR_MESSAGE);
  }
}

async function readPayload(response: Response): Promise<unknown> {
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

function errorFromResponse(status: number, payload: unknown): ApiError {
  const detail = isJsonObject(payload) ? payload.detail : undefined;
  if (status >= 500) {
    return new ApiError(status, SERVER_ERROR_MESSAGE);
  }
  if (status === 422) {
    return new ApiError(status, VALIDATION_ERROR_MESSAGE, fieldErrorsFrom(detail));
  }
  if (typeof detail === 'string' && detail.length > 0) {
    return new ApiError(status, detail);
  }
  return new ApiError(status, UNEXPECTED_ERROR_MESSAGE);
}

/** Maps the backend's 422 details (`[{ loc: ['body', field], msg }]`) to fields. */
function fieldErrorsFrom(detail: unknown): FieldErrors {
  if (!Array.isArray(detail)) {
    return {};
  }
  const errors: Partial<Record<string, string>> = {};
  for (const item of detail) {
    if (!isJsonObject(item) || !Array.isArray(item.loc) || typeof item.msg !== 'string') {
      continue;
    }
    const field: unknown = item.loc.at(-1);
    if (typeof field === 'string' && field !== 'body') {
      errors[field] ??= item.msg;
    }
  }
  return errors;
}
