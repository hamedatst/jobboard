import type { JobStatus } from "../types/job";
import { StatusBadge } from "./StatusBadge";

export function JobStatusBadge({ status }: { status: JobStatus }) {
  return (
    <StatusBadge
      tone={status === "Published" ? "healthy" : "degraded"}
      label={status}
    />
  );
}
