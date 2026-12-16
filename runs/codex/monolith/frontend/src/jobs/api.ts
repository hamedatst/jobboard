import type { Fields, Job, JobPage } from "./model";
import { ApiError as JobError, parsePage, request } from "../api.ts";

export { JobError };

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
  return parsePage(await request(path, signal, token), isJob);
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
