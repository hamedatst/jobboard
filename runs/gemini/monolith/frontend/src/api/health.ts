import { ApiError, buildApiUrl, parseJsonSafely } from "./client";
import type { HealthCheckResult, HealthPayload } from "../types/health";

function isHealthPayload(value: unknown): value is HealthPayload {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  return (
    (candidate.status === "ok" || candidate.status === "degraded") &&
    typeof candidate.service === "string" &&
    (candidate.database === "connected" || candidate.database === "unavailable") &&
    typeof candidate.timestamp === "string"
  );
}

export async function fetchHealthStatus(signal?: AbortSignal): Promise<HealthCheckResult> {
  const response = await fetch(buildApiUrl("/api/health"), {
    method: "GET",
    headers: { Accept: "application/json" },
    signal,
  });

  const payload = await parseJsonSafely(response);
  if ((response.status === 200 || response.status === 503) && isHealthPayload(payload)) {
    return {
      httpStatus: response.status,
      payload,
    };
  }

  throw new ApiError(
    "Received an unexpected response from the health endpoint.",
    response.status,
    payload
  );
}
