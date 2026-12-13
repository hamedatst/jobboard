import { ApiClientError, getApiBaseUrl, parseJsonSafe } from "./client";
import type { HealthApiResponse } from "../types/health";

function isHealthApiResponse(payload: unknown): payload is HealthApiResponse {
  if (typeof payload !== "object" || payload === null) {
    return false;
  }
  const candidate = payload as Record<string, unknown>;
  return (
    (candidate.status === "ok" || candidate.status === "degraded") &&
    typeof candidate.service === "string" &&
    (candidate.database === "available" || candidate.database === "unavailable") &&
    typeof candidate.timestamp === "string"
  );
}

export interface HealthFetchOutcome {
  httpStatus: number;
  payload: HealthApiResponse;
}

export async function fetchHealth(signal?: AbortSignal): Promise<HealthFetchOutcome> {
  let response: Response;
  try {
    response = await fetch(`${getApiBaseUrl()}/health`, {
      method: "GET",
      headers: {
        Accept: "application/json",
      },
      signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      throw error;
    }
    throw new ApiClientError(
      "Unable to reach the backend API. Confirm the backend container is running.",
    );
  }

  const parsed = await parseJsonSafe(response);
  if ((response.status === 200 || response.status === 503) && isHealthApiResponse(parsed)) {
    return {
      httpStatus: response.status,
      payload: parsed,
    };
  }

  throw new ApiClientError(
    `Backend returned an unexpected response (HTTP ${response.status}).`,
    response.status,
  );
}
