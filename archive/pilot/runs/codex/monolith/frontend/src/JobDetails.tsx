import { SignedIn } from "./Account";
import { ApplicationForm } from "./ApplicationForm";
import { readSession, type User } from "./auth";
import { postingDate, type Job } from "./jobs";
import { useResource } from "./useResource";

export function JobDetails({ id }: { id: string }) {
  if (readSession()) return <SignedIn>{user => <Details id={id} viewer={user} />}</SignedIn>;
  return <Details id={id} />;
}

function Details({ id, viewer }: { id: string; viewer?: User }) {
  const { data: job, error } = useResource<Job>(`jobs/${id}`, !!viewer);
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
    {job?.status === "Published" && viewer?.role === "Candidate" && <ApplicationForm jobId={job.id} />}
    {job && !viewer && <p className="form-link"><a href={`/login?job=${id}`}>Log in to apply</a></p>}
  </main>;
}
