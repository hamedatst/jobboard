import { apiRequest } from "./client";
import type { HealthResponse } from "../types/health";

export function fetchHealthStatus(signal?: AbortSignal): Promise<HealthResponse> {
  return apiRequest<HealthResponse>("/health", {
    method: "GET",
    signal,
  });
}
