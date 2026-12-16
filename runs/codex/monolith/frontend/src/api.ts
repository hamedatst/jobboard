export class ApiError extends Error {
  status: number;

  conflict?: "already_applied" | "job_closed";

  constructor(status: number, detail?: unknown) {
    const messages: Record<number, string> = {
      401: "Please log in again.",
      403: "You don’t have permission to manage this job.",
      404: "This posting is no longer available.",
      422: "Check the field values and try again.",
      503: "JobBoard is temporarily unavailable. Please try again in a moment.",
    };
    super(messages[status] ?? "Couldn’t reach JobBoard. Please try again.");
    this.status = status;
    if (detail === "already_applied" || detail === "job_closed") this.conflict = detail;
  }
}

export async function request(
  path: string,
  signal: AbortSignal,
  token?: string,
  options?: RequestInit,
) {
  const headers = new Headers();
  if (token) headers.set("Authorization", "Bearer " + token);
  if (options?.body) headers.set("Content-Type", "application/json");
  try {
    const response = await fetch("/api" + path, {
      ...options,
      headers,
      cache: "no-store",
      signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]),
    });
    if (!response.ok) {
      const body: unknown =
        response.status === 409 ? await response.json().catch(() => null) : null;
      const detail = body && typeof body === "object" && "detail" in body ? body.detail : undefined;
      throw new ApiError(response.status, detail);
    }
    const data: unknown = await response.json();
    return data;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(0);
  }
}

export type Page<T> = { items: T[]; total: number; page: number; page_size: number };

export function parsePage<T>(value: unknown, valid: (item: unknown) => item is T): Page<T> {
  if (!value || typeof value !== "object") throw new ApiError(0);
  const data = value as Record<string, unknown>;
  const { items, page, page_size, total } = data;
  if (
    !Array.isArray(items) ||
    !items.every(valid) ||
    typeof page !== "number" ||
    !Number.isInteger(page) ||
    page < 1 ||
    typeof page_size !== "number" ||
    !Number.isInteger(page_size) ||
    page_size < 1 ||
    typeof total !== "number" ||
    !Number.isInteger(total) ||
    total < 0
  )
    throw new ApiError(0);
  return { items, page, page_size, total };
}
