/** Base path of the public API. Requests are same-origin and reach the API gateway. */
export const API_BASE_PATH = '/api';

/** A request that failed before a usable response was received. */
export class ApiError extends Error {
  readonly status: number | null;

  constructor(message: string, status: number | null, options?: ErrorOptions) {
    super(message, options);
    this.name = 'ApiError';
    this.status = status;
  }
}

export interface ApiResponse {
  status: number;
  body: unknown;
}

/**
 * Performs a GET request and returns the status code with the parsed JSON body (or `null`).
 * Network failures raise {@link ApiError}; aborted requests re-throw the abort error.
 */
export async function apiGet(path: string, signal?: AbortSignal): Promise<ApiResponse> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE_PATH}${path}`, {
      headers: { Accept: 'application/json' },
      signal,
    });
  } catch (error) {
    if (signal?.aborted) {
      throw error;
    }
    throw new ApiError('The server could not be reached.', null, { cause: error });
  }
  return { status: response.status, body: await readJsonBody(response) };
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
