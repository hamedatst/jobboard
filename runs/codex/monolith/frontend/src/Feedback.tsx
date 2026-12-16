import {
  BadgeCheck,
  CircleCheck,
  CircleX,
  Clock3,
  FolderClosed,
  Info,
  LoaderCircle,
  SearchX,
  type LucideIcon,
} from "lucide-react";
import type { ReactNode } from "react";
import type { Status } from "./applications/model";
import type { Job } from "./jobs/model";

const indicators = {
  Submitted: Clock3,
  Reviewed: BadgeCheck,
  Rejected: CircleX,
  Published: CircleCheck,
  Closed: FolderClosed,
};

export function StatusBadge({ value }: { value: Status | Job["status"] }) {
  const Icon = indicators[value];
  return (
    <span className={"badge " + value.toLowerCase()}>
      <Icon size={16} aria-hidden="true" />
      {value}
    </span>
  );
}

export function Loading({ children }: { children: ReactNode }) {
  return (
    <p className="loading" role="status">
      <LoaderCircle size={20} aria-hidden="true" />
      {children}
    </p>
  );
}

type EmptyProps = { title: string; icon?: LucideIcon; children?: ReactNode };
export function EmptyState({ title, icon: Icon = SearchX, children }: EmptyProps) {
  return (
    <div className="empty">
      <div className="empty-art" aria-hidden="true">
        <Icon size={36} strokeWidth={1.7} />
      </div>
      <h2>{title}</h2>
      {children}
    </div>
  );
}

export function Notice({
  children,
  informational = false,
}: {
  children: ReactNode;
  informational?: boolean;
}) {
  const Icon = informational ? Info : CircleCheck;
  return (
    <p className="notice" role="status">
      <Icon size={19} aria-hidden="true" />
      {children}
    </p>
  );
}
