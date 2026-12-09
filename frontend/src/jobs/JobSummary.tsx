import { ArrowUpRight, CalendarDays, Clock3, MapPin, Monitor } from "lucide-react";
import type { Job } from "./model";

export function JobTags({ job }: { job: Job }) {
  return (
    <ul className="job-tags" aria-label="Job attributes">
      <li>
        <Monitor size={15} aria-hidden="true" />
        {job.work_mode}
      </li>
      <li>
        <Clock3 size={15} aria-hidden="true" />
        {job.employment_type}
      </li>
    </ul>
  );
}

export function JobSummary({
  job,
  href,
  detail = false,
}: {
  job: Job;
  href?: string;
  detail?: boolean;
}) {
  const company = job.company_name.trim();
  const palette = (company.codePointAt(0) ?? 0) % 4;
  const title = href ? <a href={href}>{job.title}</a> : job.title;
  return (
    <div className="job-summary">
      <div className={"monogram tone-" + palette} aria-hidden="true">
        {Array.from(company)[0]?.toUpperCase()}
      </div>
      <div className="job-info">
        {detail ? <h1>{title}</h1> : <h2>{title}</h2>}
        <p className="company-line">
          <strong>{company}</strong>{" "}
          <span>
            <MapPin size={16} aria-hidden="true" />
            {job.location}
          </span>
        </p>
      </div>
      <JobTags job={job} />
      <time dateTime={job.created_at}>
        <CalendarDays size={16} aria-hidden="true" />
        <span className="sr-only">Posted </span>
        {new Date(job.created_at).toLocaleDateString("en-GB", { dateStyle: "medium" })}
      </time>
      {href && (
        <span className="job-arrow">
          <ArrowUpRight size={20} aria-hidden="true" />
        </span>
      )}
    </div>
  );
}
