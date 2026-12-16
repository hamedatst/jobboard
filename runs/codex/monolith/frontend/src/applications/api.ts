import { ApiError, parsePage, request } from "../api.ts";
import { statuses, validResume } from "./model.ts";
import type { Application, Applicant, Status, Submission, TrackedApplication } from "./model";

function isApplication(value: unknown): value is Application {
  if (!value || typeof value !== "object") return false;
  const item = value as Record<string, unknown>;
  return (
    [item.id, item.job_id, item.candidate_id].every(Number.isInteger) &&
    statuses.some((status) => status === item.status) &&
    typeof item.cover_letter === "string" &&
    (item.resume_url === null ||
      (typeof item.resume_url === "string" && validResume(item.resume_url))) &&
    typeof item.created_at === "string" &&
    Number.isFinite(Date.parse(item.created_at)) &&
    typeof item.updated_at === "string" &&
    Number.isFinite(Date.parse(item.updated_at))
  );
}

export async function getApplications(path: string, signal: AbortSignal, token?: string) {
  const data = await request(path, signal, token);
  return parsePage(
    data,
    (item): item is TrackedApplication =>
      isApplication(item) && "job_title" in item && typeof item.job_title === "string",
  );
}

export async function getApplicants(path: string, signal: AbortSignal, token?: string) {
  const data = await request(path, signal, token);
  if (
    !data ||
    typeof data !== "object" ||
    !("job_title" in data) ||
    typeof data.job_title !== "string"
  )
    throw new ApiError(0);
  const page = parsePage(
    data,
    (item): item is Applicant =>
      isApplication(item) && "candidate_email" in item && typeof item.candidate_email === "string",
  );
  return { ...page, job_title: data.job_title };
}

export async function submitApplication(
  jobId: number,
  fields: Submission,
  token: string,
  signal: AbortSignal,
) {
  const data = await request(`/jobs/${jobId}/applications`, signal, token, {
    method: "POST",
    body: JSON.stringify(fields),
  });
  if (!isApplication(data) || data.job_id !== jobId || data.status !== "Submitted")
    throw new ApiError(0);
  return data;
}

export async function updateStatus(id: number, status: Status, token: string, signal: AbortSignal) {
  const data = await request(`/applications/${id}/status`, signal, token, {
    method: "PATCH",
    body: JSON.stringify({ status }),
  });
  if (!isApplication(data) || data.id !== id || data.status !== status) throw new ApiError(0);
  return data;
}
