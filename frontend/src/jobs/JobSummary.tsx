import type { Job, JobPage } from "./model";
import { pageLink } from "./model";
import type { JobError } from "./api";

export function JobTags({ job }: { job: Job }) {
  return (
    <ul className="job-tags" aria-label="Job attributes">
      <li>{job.work_mode}</li>
      <li>{job.employment_type}</li>
    </ul>
  );
}

export function JobSummary({ job, href }: { job: Job; href?: string }) {
  const title = href ? <a href={href}>{job.title}</a> : job.title;
  return (
    <div className="job-summary">
      <div className="monogram" aria-hidden="true">
        {Array.from(job.company_name.trim())[0]?.toUpperCase()}
      </div>
      <div>
        <h2>{title}</h2>
        <p>
          {job.company_name} · {job.location}
        </p>
        <JobTags job={job} />
      </div>
      <time dateTime={job.created_at}>
        {new Date(job.created_at).toLocaleDateString("en-GB", { dateStyle: "medium" })}
      </time>
    </div>
  );
}

type PaginationProps = { data: JobPage; path: string; filters?: URLSearchParams };

export function Pagination({ data, path, filters = new URLSearchParams() }: PaginationProps) {
  const pages = Math.max(1, Math.ceil(data.total / data.page_size));
  if (data.page > pages) return <a href={pageLink(path, filters, 1)}>Return to the first page</a>;
  if (pages <= 1) return null;
  return (
    <nav className="pagination" aria-label="Job pages">
      {data.page > 1 && <a href={pageLink(path, filters, data.page - 1)}>Previous</a>}
      <span>
        Page {data.page} of {pages}
      </span>
      {data.page < pages && <a href={pageLink(path, filters, data.page + 1)}>Next</a>}
    </nav>
  );
}

export function LoadError({ error, retry }: { error: JobError; retry: () => void }) {
  return (
    <div className="empty">
      <p role="alert">{error.message}</p>
      {error.status !== 404 && (
        <button type="button" onClick={retry}>
          Try again
        </button>
      )}
    </div>
  );
}
