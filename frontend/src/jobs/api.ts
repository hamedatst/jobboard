import type { Fields, Job, JobPage } from "./model";

export class JobError extends Error {
  status: number;

  constructor(status: number) {
    const messages: Record<number, string> = {
      401: "Please log in again.",
      403: "You don’t have permission to manage this job.",
      404: "This posting is no longer available.",
      422: "Check the field values and try again.",
    };
    super(messages[status] ?? "Couldn’t reach JobBoard. Please try again.");
    this.status = status;
  }
}

async function request(path: string, signal: AbortSignal, token?: string, options?: RequestInit) {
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
    if (!response.ok) throw new JobError(response.status);
    const data: unknown = await response.json();
    return data;
  } catch (error) {
    if (error instanceof JobError) throw error;
    throw new JobError(0);
  }
}

function isJob(item: unknown): item is Job {
  if (!item || typeof item !== "object") return false;
  const data: Record<string, unknown> = { ...item };
  return (
    Number.isInteger(data.id) &&
    Number.isInteger(data.employer_id) &&
    (data.status === "Published" || data.status === "Closed") &&
    [
      "title",
      "company_name",
      "location",
      "description",
      "work_mode",
      "employment_type",
      "created_at",
      "updated_at",
    ].every((key) => typeof data[key] === "string")
  );
}

function parseJob(data: unknown): Job {
  if (!isJob(data)) throw new JobError(0);
  return data;
}

export async function getJob(path: string, signal: AbortSignal) {
  return parseJob(await request(path, signal));
}

export async function getJobs(path: string, signal: AbortSignal, token?: string): Promise<JobPage> {
  const data = await request(path, signal, token);
  if (
    !data ||
    typeof data !== "object" ||
    !("items" in data) ||
    !Array.isArray(data.items) ||
    !data.items.every(isJob) ||
    !("page" in data) ||
    typeof data.page !== "number" ||
    data.page < 1 ||
    !("page_size" in data) ||
    typeof data.page_size !== "number" ||
    data.page_size < 1 ||
    !("total" in data) ||
    typeof data.total !== "number"
  ) {
    throw new JobError(0);
  }
  return { items: data.items, page: data.page, page_size: data.page_size, total: data.total };
}

export async function saveJob(
  token: string,
  signal: AbortSignal,
  fields: Partial<Fields> | { status: "Closed" },
  id?: number,
) {
  const path = id === undefined ? "/jobs" : "/jobs/" + id;
  return parseJob(
    await request(path, signal, token, {
      method: id === undefined ? "POST" : "PATCH",
      body: JSON.stringify(fields),
    }),
  );
}
