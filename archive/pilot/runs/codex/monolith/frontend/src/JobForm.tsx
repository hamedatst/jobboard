import { useState, type FormEvent } from "react";
import { protectedRequest, type User } from "./auth";
import { employmentTypes, workModes, type Job } from "./jobs";
import { errorMessage, useResource } from "./useResource";

export function EditJob({ id, user }: { id: string; user: User }) {
  const { data: job, error } = useResource<Job>(`jobs/${id}`, true);
  if (error) return <main><p role="alert">{error}</p><a href="/employer/jobs">Manage jobs</a></main>;
  if (!job) return <main><p role="status">Loading job…</p></main>;
  if (job.employer_id !== user.id) return <main><p role="alert">Only the employer who owns this job can change it.</p></main>;
  return <JobForm job={job} />;
}

export function JobForm({ job }: { job?: Job }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const fields = new FormData(event.currentTarget);
    const changes = Object.fromEntries([...fields].filter(([key, value]) => !job || value !== job[key as keyof Job]));
    setBusy(true);
    setError("");
    try {
      if (Object.keys(changes).length) {
        await protectedRequest(job ? `jobs/${job.id}` : "jobs", {
          method: job ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(changes),
        });
      }
      location.assign("/employer/jobs");
    } catch (reason) {
      setError(errorMessage(reason));
      setBusy(false);
    }
  }
  return <main>
    <a href="/employer/jobs">Manage jobs</a>
    <h1>{job ? "Edit job" : "Create job"}</h1>
    <section><form onSubmit={submit}>
      <label>Title<input name="title" defaultValue={job?.title} required minLength={3} maxLength={120} /></label>
      <label>Company name<input name="company_name" defaultValue={job?.company_name} required minLength={2} maxLength={100} /></label>
      <label>Location<input name="location" defaultValue={job?.location} required minLength={2} maxLength={100} /></label>
      <label>Work mode<select name="work_mode" defaultValue={job?.work_mode ?? ""} required>
        <option value="" disabled>Choose work mode</option>{workModes.map(mode => <option key={mode}>{mode}</option>)}
      </select></label>
      <label>Employment type<select name="employment_type" defaultValue={job?.employment_type ?? ""} required>
        <option value="" disabled>Choose employment type</option>{employmentTypes.map(type => <option key={type}>{type}</option>)}
      </select></label>
      <label>Description<textarea name="description" rows={8} required minLength={30} maxLength={5000} defaultValue={job?.description} /></label>
      {error && <p role="alert">{error}</p>}
      <button type="submit" className="primary" disabled={busy}>{job ? "Save changes" : "Publish job"}</button>
    </form></section>
  </main>;
}
