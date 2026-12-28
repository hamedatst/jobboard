/**
 * Shared HTTP API client for communicating with the FastAPI backend.
 *
 * Defaults to `/api` (same-origin via Vite dev proxy or Nginx reverse proxy)
 * and can be overridden via `VITE_API_BASE_URL` when needed.
 */

const DEFAULT_API_BASE_URL = "/api";

export class ApiError extends Error {
  public readonly status: number;
  public readonly code: string | null;

  constructor(message: string, status: number, code: string | null = null) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

export function getApiBaseUrl(): string {
  const configured = import.meta.env.VITE_API_BASE_URL;
  if (typeof configured === "string" && configured.trim().length > 0) {
    return configured.trim().replace(/\/+$/, "");
  }
  return DEFAULT_API_BASE_URL;
}

export function buildApiUrl(path: string): string {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  return `${getApiBaseUrl()}${normalizedPath}`;
}

export interface ApiRequestOptions {
  method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  body?: unknown;
  token?: string | null;
  signal?: AbortSignal;
}

export async function apiRequest<T>(path: string, options: ApiRequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = {
    Accept: "application/json",
  };

  if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
  }

  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }

  let response: Response;
  try {
    response = await fetch(buildApiUrl(path), {
      method: options.method ?? "GET",
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: options.signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      throw error;
    }
    throw new ApiError("Unable to reach the backend service.", 0, "network_error");
  }

  const contentType = response.headers.get("content-type") ?? "";
  const isJson = contentType.includes("application/json");
  const payload = isJson ? ((await response.json()) as unknown) : null;

  if (!response.ok) {
    const detail = extractSafeErrorDetail(payload, response.status);
    const code = extractErrorCode(payload);
    throw new ApiError(detail, response.status, code);
  }

  return payload as T;
}

function extractSafeErrorDetail(payload: unknown, status: number): string {
  if (payload !== null && typeof payload === "object" && "detail" in payload) {
    const detail = (payload as { detail: unknown }).detail;
    if (typeof detail === "string" && detail.trim().length > 0) {
      return detail;
    }
    if (Array.isArray(detail) && detail.length > 0) {
      const first = detail[0];
      if (
        first !== null &&
        typeof first === "object" &&
        "msg" in first &&
        typeof (first as { msg: unknown }).msg === "string"
      ) {
        return (first as { msg: string }).msg;
      }
    }
  }
  if (status === 401) {
    return "Authentication failed. Please check your credentials and try again.";
  }
  if (status === 403) {
    return "You do not have permission to perform this action.";
  }
  if (status === 409) {
    return "This request conflicts with an existing record.";
  }
  if (status === 422) {
    return "Please check the highlighted form inputs and try again.";
  }
  if (status === 503) {
    return "The backend service or database is temporarily unavailable.";
  }
  return "The request could not be completed. Please try again.";
}

function extractErrorCode(payload: unknown): string | null {
  if (
    payload !== null &&
    typeof payload === "object" &&
    "code" in payload &&
    typeof (payload as { code: unknown }).code === "string"
  ) {
    return (payload as { code: string }).code;
  }
  return null;
}
