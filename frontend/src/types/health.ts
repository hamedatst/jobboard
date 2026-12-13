/** JSON payload returned by GET /api/health. */
export interface HealthApiResponse {
  status: "ok" | "degraded";
  service: string;
  database: "available" | "unavailable";
  timestamp: string;
}

export type HealthViewPhase = "loading" | "healthy" | "degraded" | "error";

export interface HealthViewState {
  phase: HealthViewPhase;
  isRefreshing: boolean;
  data: HealthApiResponse | null;
  errorMessage: string | null;
  lastCheckedAt: string | null;
}
