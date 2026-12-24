import { ApiError, buildApiUrl } from './client';
import type { PlatformHealthResponse } from '../types/health';

export interface HealthCheckResult {
  httpStatus: number;
  healthy: boolean;
  payload: PlatformHealthResponse;
}

export async function fetchPlatformHealth(signal?: AbortSignal): Promise<HealthCheckResult> {
  let response: Response;
  try {
    response = await fetch(buildApiUrl('/api/health'), {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw error;
    }
    throw new ApiError(
      'Unable to reach the JobBoard API gateway. Please verify the local services are running and retry.',
      0,
    );
  }

  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    throw new ApiError('Received an unexpected response from the health endpoint.', response.status);
  }

  if (
    !body ||
    typeof body !== 'object' ||
    !('status' in body) ||
    !('services' in body)
  ) {
    throw new ApiError('Health response is missing required service status details.', response.status);
  }

  return {
    httpStatus: response.status,
    healthy: response.status === 200,
    payload: body as PlatformHealthResponse,
  };
}
