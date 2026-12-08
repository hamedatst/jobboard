import type { Job } from "./model";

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
