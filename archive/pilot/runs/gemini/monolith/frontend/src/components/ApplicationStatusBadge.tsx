import type { ApplicationStatus } from "../types/application";
import { StatusBadge, type StatusTone } from "./StatusBadge";

function mapStatusToTone(status: ApplicationStatus): StatusTone {
  switch (status) {
    case "Reviewed":
      return "healthy";
    case "Rejected":
      return "error";
    case "Submitted":
      return "info";
  }
}

export function ApplicationStatusBadge({ status }: { status: ApplicationStatus }) {
  return <StatusBadge tone={mapStatusToTone(status)} label={status} />;
}
