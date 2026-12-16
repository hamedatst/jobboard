import type { ApplicationStatus } from "../../types/application";
import { StatusBadge, type StatusTone } from "../ui/StatusBadge";

const STATUS_TONE_MAP: Record<ApplicationStatus, StatusTone> = {
  Submitted: "neutral",
  Reviewed: "success",
  Rejected: "error",
};

export interface ApplicationStatusBadgeProps {
  status: ApplicationStatus;
}

export function ApplicationStatusBadge({ status }: ApplicationStatusBadgeProps) {
  return <StatusBadge tone={STATUS_TONE_MAP[status]} label={status} />;
}
