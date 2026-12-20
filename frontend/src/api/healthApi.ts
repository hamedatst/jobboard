import type {
  ComponentStatus,
  DatabaseStatus,
  PlatformHealth,
  ServiceHealth,
} from '../types/health';
import { ApiError, apiGet } from './httpClient';

/**
 * Fetches the aggregated platform health. Both 200 (healthy) and 503 (degraded) carry a
 * health report; any other response is treated as an error.
 */
export async function fetchPlatformHealth(signal?: AbortSignal): Promise<PlatformHealth> {
  const { status, body } = await apiGet('/health', signal);
  const health = status === 200 || status === 503 ? parsePlatformHealth(body) : null;
  if (!health) {
    throw new ApiError('Unexpected health response.', status);
  }
  return health;
}

export function parsePlatformHealth(value: unknown): PlatformHealth | null {
  if (!isRecord(value) || !isComponentStatus(value.status) || !Array.isArray(value.services)) {
    return null;
  }
  const services: ServiceHealth[] = [];
  for (const entry of value.services) {
    const service = parseServiceHealth(entry);
    if (!service) {
      return null;
    }
    services.push(service);
  }
  return { status: value.status, services };
}

function parseServiceHealth(value: unknown): ServiceHealth | null {
  if (
    !isRecord(value) ||
    typeof value.name !== 'string' ||
    !isComponentStatus(value.status) ||
    !isDatabaseStatus(value.database)
  ) {
    return null;
  }
  return { name: value.name, status: value.status, database: value.database };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isComponentStatus(value: unknown): value is ComponentStatus {
  return value === 'ok' || value === 'unavailable';
}

function isDatabaseStatus(value: unknown): value is DatabaseStatus {
  return isComponentStatus(value) || value === 'unknown';
}
