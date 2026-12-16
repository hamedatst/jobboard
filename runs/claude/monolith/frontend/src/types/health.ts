/** Component status values in the `GET /api/health` response body. */
export type HealthComponentStatus = 'ok' | 'unavailable';

/** Response body of `GET /api/health` (HTTP 200 when healthy, 503 when the database is down). */
export interface HealthPayload {
  status: HealthComponentStatus;
  database: HealthComponentStatus;
}

/** Availability of a service as seen by the browser; `unknown` when it cannot be determined. */
export type ServiceState = 'operational' | 'unavailable' | 'unknown';

export interface ServiceHealth {
  api: ServiceState;
  database: ServiceState;
}
