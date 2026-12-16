export class ApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, '') ?? '';

export function buildApiUrl(path: string): string {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return `${API_BASE_URL}${normalizedPath}`;
}

export async function requestJson<T>(
  path: string,
  options: RequestInit = {},
): Promise<{ status: number; data: T }> {
  let response: Response;
  try {
    response = await fetch(buildApiUrl(path), {
      ...options,
      headers: {
        Accept: 'application/json',
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        ...options.headers,
      },
    });
  } catch {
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
    const safeDetail =
      parsedBody &&
      typeof parsedBody === 'object' &&
      'detail' in parsedBody &&
      typeof (parsedBody as { detail: unknown }).detail === 'string'
        ? (parsedBody as { detail: string }).detail
        : 'The request could not be completed at this time.';
    throw new ApiError(safeDetail, response.status);
  }

  return { status: response.status, data: parsedBody as T };
}
