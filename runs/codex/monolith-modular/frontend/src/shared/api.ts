export interface SessionAccess {
  token: string;
  logout: () => void;
}

export class ApiError extends Error {
  constructor(public readonly status: number, message: string) { super(message); }
}

export async function request(path: string, method: string, signal: AbortSignal, token?: string, body?: object, safeDetails: readonly string[] = []): Promise<unknown> {
  const headers = new Headers();
  if (token) headers.set('Authorization', 'Bearer ' + token);
  if (body) headers.set('Content-Type', 'application/json');
  const response = await fetch('/api' + path, {
    method, headers, cache: 'no-store', signal: AbortSignal.any([signal, AbortSignal.timeout(12000)]),
    body: body && JSON.stringify(body),
  });
  if (!response.ok) {
    const messages: Record<number, string> = {
      401: 'Log in again to continue.',
      403: 'You do not have permission for this action.',
      404: 'This posting is unavailable.',
      409: 'The request conflicts with an existing record.',
      422: 'Check the field values and try again.',
    };
    if (safeDetails.length) {
      const problem: unknown = await response.json().catch(() => null);
      if (record(problem) && typeof problem.detail === 'string' && safeDetails.includes(problem.detail)) {
        throw new ApiError(response.status, problem.detail);
      }
    }
    throw new ApiError(response.status, messages[response.status] ?? 'JobBoard is unavailable. Try again.');
  }
  return response.json();
}

export function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

export function errorMessage(error: unknown) {
  return error instanceof ApiError ? error.message : 'Unable to reach JobBoard. Please try again.';
}
