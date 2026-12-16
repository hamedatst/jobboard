import { useState, type FormEvent } from "react";
import { protectedRequest } from "./auth";
import { Pagination, type Page } from "./Pagination";
import { errorMessage, useResource } from "./useResource";

const statuses = ["Submitted", "Reviewed", "Rejected"] as const;
type Status = typeof statuses[number];
type Application = { id: number; job_id: number; status: Status; created_at: string };
type Tracked = Application & { job_title: string; job_status: "Published" | "Closed" };
type Applicant = Application & { candidate_email: string; cover_letter: string; resume_url: string | null };

function SubmittedOn({ date }: { date: string }) {
  return <time dateTime={date}>Submitted {new Date(date).toLocaleDateString(undefined, {
    day: "numeric", month: "short", year: "numeric",
  })}</time>;
}

export function MyApplications() {
  const { data, error } = useResource<Page<Tracked>>(`me/applications${location.search}`, true);
  return <main className="jobs-page">
    <h1>My applications</h1>
    <a href="/jobs">Browse jobs</a>
    {error && <p role="alert">{error}</p>}
    {!data && !error && <p role="status">Loading applications…</p>}
    {data && <>
      {!data.items.length && <p className="form-link">No applications on this page.</p>}
      <ul className="job-list">{data.items.map(item => <li key={item.id}><article>
        <h2>{item.job_status === "Published" ? <a href={`/jobs/${item.job_id}`}>{item.job_title}</a> : item.job_title}</h2>
        {item.job_status === "Closed" && <p>Job closed</p>}
        <div className="job-footer"><SubmittedOn date={item.created_at} /><strong>{item.status}</strong></div>
      </article></li>)}</ul>
      <Pagination result={data} />
    </>}
  </main>;
}

function ApplicantCard({ item }: { item: Applicant }) {
  const [current, setCurrent] = useState(item.status);
  const [selected, setSelected] = useState(item.status);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || selected === current) return;
    setBusy(true);
    setError("");
    try {
      const result = await protectedRequest<Application>(`applications/${item.id}/status`, {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status: selected }),
      });
      setCurrent(result.status);
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setBusy(false);
    }
  }

  return <article>
    <h2>{item.candidate_email}</h2>
    <p><SubmittedOn date={item.created_at} /></p>
    <h3>Cover letter</h3>
    <p className="description">{item.cover_letter}</p>
    {item.resume_url && /^https?:\/\//i.test(item.resume_url) &&
      <p><a href={item.resume_url} target="_blank" rel="noopener noreferrer">Open résumé</a></p>}
    <div className="job-footer">
      <strong role="status">{current}</strong>
      <form className="actions" onSubmit={save}>
        <label>Application status
          <select value={selected} disabled={busy} onChange={event => setSelected(event.target.value as Status)}>
            {statuses.map(status => <option key={status}>{status}</option>)}
          </select>
        </label>
        <button disabled={busy || selected === current}>Save status</button>
      </form>
    </div>
    {error && <p role="alert">{error}</p>}
  </article>;
}

export function JobApplicants({ id }: { id: string }) {
  const { data, error } = useResource<Page<Applicant> & { job_title: string }>(`jobs/${id}/applications${location.search}`, true);
  return <main className="jobs-page">
    <a href="/employer/jobs">Manage jobs</a>
    <h1>Applicants</h1>
    {error && <p role="alert">{error}</p>}
    {!data && !error && <p role="status">Loading applicants…</p>}
    {data && <>
      <h2><a href={`/jobs/${id}`}>{data.job_title}</a></h2>
      {!data.items.length && <p className="form-link">No applicants on this page.</p>}
      <ul className="job-list">{data.items.map(item => <li key={item.id}><ApplicantCard item={item} /></li>)}</ul>
      <Pagination result={data} />
    </>}
  </main>;
}
