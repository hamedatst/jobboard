import type { HealthComponentStatus, HealthPayload, ServiceHealth } from '../types/health';
import { NetworkError, sendApiRequest, type ApiResponse } from './client';

const API_UNREACHABLE: ServiceHealth = { api: 'unavailable', database: 'unknown' };

function isComponentStatus(value: unknown): value is HealthComponentStatus {
  return value === 'ok' || value === 'unavailable';
}

function isHealthPayload(value: unknown): value is HealthPayload {
  return (
    typeof value === 'object' &&
    value !== null &&
    'status' in value &&
    'database' in value &&
    isComponentStatus(value.status) &&
    isComponentStatus(value.database)
  );
}

/**
 * Checks the backend health endpoint.
 *
 * Every HTTP or network outcome resolves to a `ServiceHealth`: HTTP 200/503 with a health
 * body means the API answered; anything else (no response, proxy error, unexpected body)
 * means the API is unreachable. The promise rejects only when the request is aborted.
 */
export async function fetchServiceHealth(signal?: AbortSignal): Promise<ServiceHealth> {
  let response: ApiResponse;
  try {
    response = await sendApiRequest('/api/health', { signal: signal ?? null });
  } catch (error) {
    if (error instanceof NetworkError) {
      return API_UNREACHABLE;
    }
    throw error;
  }

  const answeredByApi = response.status === 200 || response.status === 503;
  if (!answeredByApi || !isHealthPayload(response.body)) {
    return API_UNREACHABLE;
  }
  return {
    api: 'operational',
    database: response.body.database === 'ok' ? 'operational' : 'unavailable',
  };
}
