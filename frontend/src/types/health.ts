export interface HealthPayload {
  status: "ok" | "degraded";
  service: string;
  database: "connected" | "unavailable";
  timestamp: string;
}

export interface HealthCheckResult {
  httpStatus: number;
  payload: HealthPayload;
}

export type HealthViewStatus = "loading" | "healthy" | "degraded" | "unreachable";

export interface HealthState {
  viewStatus: HealthViewStatus;
  data: HealthPayload | null;
  httpStatus: number | null;
  errorMessage: string | null;
}
