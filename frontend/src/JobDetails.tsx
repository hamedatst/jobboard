import { readSession } from "./auth";
import { postingDate, type Job } from "./jobs";
import { useResource } from "./useResource";

export function JobDetails({ id }: { id: string }) {
  const { data: job, error } = useResource<Job>(`jobs/${id}`, !!readSession());
  return <main className="jobs-page">
    <a href="/jobs">Browse jobs</a>
    {error && <p role="alert">{error}</p>}
    {!job && !error && <p role="status">Loading job…</p>}
    {job && <article className="job-details">
      <h1>{job.title}</h1>
      <p className="company">{job.company_name}</p>
      <p>{[job.location, job.work_mode, job.employment_type].join(" · ")}</p>
      <p>{job.status} · Posted {postingDate(job)}</p>
      <h2>Job description</h2>
      <p className="description">{job.description}</p>
    </article>}
  </main>;
}
