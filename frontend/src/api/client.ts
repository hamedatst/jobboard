export class ApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

const API_BASE_URL =
  (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, '') ?? '';

export function buildApiUrl(path: string): string {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return `${API_BASE_URL}${normalizedPath}`;
}

function extractSafeErrorMessage(parsedBody: unknown, status: number): string {
  if (parsedBody && typeof parsedBody === 'object' && 'detail' in parsedBody) {
    const detail = (parsedBody as { detail: unknown }).detail;
    if (typeof detail === 'string' && detail.trim().length > 0) {
      return detail;
    }
    if (Array.isArray(detail) && detail.length > 0) {
      const first = detail[0];
      if (first && typeof first === 'object' && 'msg' in first && typeof first.msg === 'string') {
        return first.msg.replace(/^Value error,\s*/i, '');
      }
    }
  }
  if (status === 401) {
    return 'Authentication is required to perform this action.';
  }
  if (status === 403) {
    return 'You do not have permission to perform this action.';
  }
  if (status === 409) {
    return 'This request conflicts with an existing record.';
  }
  if (status === 422) {
    return 'Please review the submitted details and try again.';
  }
  return 'The request could not be completed at this time.';
}

export interface JsonRequestOptions extends Omit<RequestInit, 'headers'> {
  headers?: Record<string, string>;
  token?: string | null;
}

export async function requestJson<T>(
  path: string,
  options: JsonRequestOptions = {},
): Promise<{ status: number; data: T }> {
  const { token, headers = {}, ...rest } = options;
  const mergedHeaders: Record<string, string> = {
    Accept: 'application/json',
    ...(rest.body ? { 'Content-Type': 'application/json' } : {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...headers,
  };

  let response: Response;
  try {
    response = await fetch(buildApiUrl(path), {
      ...rest,
      headers: mergedHeaders,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw error;
    }
    throw new ApiError(
      'Unable to reach the JobBoard API gateway. Please check that the services are running and try again.',
      0,
    );
  }

  let parsedBody: unknown = null;
  try {
    parsedBody = await response.json();
  } catch {
    parsedBody = null;
  }

  if (!response.ok) {
    throw new ApiError(extractSafeErrorMessage(parsedBody, response.status), response.status);
  }

  return { status: response.status, data: parsedBody as T };
}
