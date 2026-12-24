import type { Availability, ServiceHealth } from '../types/health';
import { ApiError, sendRequest } from './client';
import { isJsonObject } from './decode';

/** The backend could not be reached, or failed without reporting its health. */
const BACKEND_UNAVAILABLE: ServiceHealth = { backend: 'unavailable', database: 'unknown' };
/** An unexpected response, e.g. from a misconfigured proxy. */
const UNKNOWN: ServiceHealth = { backend: 'unknown', database: 'unknown' };

/**
 * Database availability from the backend's health body
 * (`{"status": "ok" | "unavailable", "database": "ok" | "unavailable"}`),
 * or `null` if the body is not a health report.
 */
function databaseAvailability(payload: unknown): Availability | null {
  if (!isJsonObject(payload) || typeof payload.database !== 'string') {
    return null;
  }
  return payload.database === 'ok' ? 'available' : 'unavailable';
}

/**
 * GET /api/health — the current health of the backend and its database.
 *
 * An unhealthy service is a result, not an error: `200` means both are
 * available; `503` with a health report means the backend runs but the
 * database is unavailable; network failures and other server errors (e.g.
 * `502` from the proxy when the backend is down) mean the backend is
 * unavailable. Only an aborted request rejects.
 */
export async function fetchServiceHealth(signal?: AbortSignal): Promise<ServiceHealth> {
  let response;
  try {
    response = await sendRequest('/health', { signal });
  } catch (error) {
    if (error instanceof ApiError) {
      return BACKEND_UNAVAILABLE;
    }
    throw error;
  }

  const database = databaseAvailability(response.payload);
  if ((response.status === 200 || response.status === 503) && database !== null) {
    return { backend: 'available', database };
  }
  return response.status >= 500 ? BACKEND_UNAVAILABLE : UNKNOWN;
}
