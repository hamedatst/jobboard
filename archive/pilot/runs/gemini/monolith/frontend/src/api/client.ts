const DEFAULT_API_BASE_URL = "/api";

export function getApiBaseUrl(): string {
  const configured = import.meta.env.VITE_API_BASE_URL;
  if (typeof configured === "string" && configured.trim().length > 0) {
    return configured.trim().replace(/\/+$/, "");
  }
  return DEFAULT_API_BASE_URL;
}

export class ApiClientError extends Error {
  readonly statusCode: number | null;

  constructor(message: string, statusCode: number | null = null) {
    super(message);
    this.name = "ApiClientError";
    this.statusCode = statusCode;
  }
}

export async function parseJsonSafe(response: Response): Promise<unknown> {
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().includes("application/json")) {
    return null;
  }
  try {
    return await response.json();
  } catch {
    return null;
  }
}

export function extractErrorMessage(payload: unknown, statusCode: number): string {
  if (typeof payload === "object" && payload !== null && "detail" in payload) {
    const detail = (payload as { detail: unknown }).detail;
    if (typeof detail === "string" && detail.trim().length > 0) {
      return detail.trim();
    }
    if (Array.isArray(detail) && detail.length > 0) {
      const messages = detail
        .map((item) => {
          if (typeof item === "object" && item !== null && "msg" in item) {
            const msg = (item as { msg: unknown }).msg;
            return typeof msg === "string" ? msg.trim() : null;
          }
          return null;
        })
        .filter((msg): msg is string => Boolean(msg));
      if (messages.length > 0) {
        return messages.join(" ");
      }
    }
  }
  if (statusCode === 401) {
    return "Authentication failed. Please check your credentials and try again.";
  }
  if (statusCode === 403) {
    return "You do not have permission to perform this action.";
  }
  if (statusCode === 409) {
    return "This request conflicts with an existing resource.";
  }
  if (statusCode === 422) {
    return "Please review the submitted fields and fix any validation errors.";
  }
  if (statusCode >= 500) {
    return "The server is temporarily unavailable. Please try again shortly.";
  }
  return `Request failed with HTTP ${statusCode}.`;
}

export interface ApiRequestOptions {
  method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  body?: unknown;
  accessToken?: string | null;
  signal?: AbortSignal;
}

export async function apiJsonRequest<T>(
  path: string,
  options: ApiRequestOptions = {},
): Promise<T> {
  const headers: Record<string, string> = {
    Accept: "application/json",
  };
  if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
  }
  if (options.accessToken) {
    headers["Authorization"] = `Bearer ${options.accessToken}`;
  }

  let response: Response;
  try {
    response = await fetch(`${getApiBaseUrl()}${path}`, {
      method: options.method ?? "GET",
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: options.signal,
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
  if (!response.ok) {
    throw new ApiClientError(
      extractErrorMessage(parsed, response.status),
      response.status,
    );
  }

  if (parsed === null) {
    throw new ApiClientError("Server returned an empty or invalid response.", response.status);
  }

  return parsed as T;
}
