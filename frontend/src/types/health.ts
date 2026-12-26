export type ServiceHealthValue = "ok" | "unhealthy";
export type DatabaseHealthValue = "ok" | "unavailable";

export interface HealthResponse {
  status: ServiceHealthValue;
  database: DatabaseHealthValue;
}

export type HealthCheckStatus = "loading" | "healthy" | "unavailable";

export interface HealthCheckState {
  status: HealthCheckStatus;
  data: HealthResponse | null;
  errorMessage: string | null;
  checkedAt: string | null;
}
