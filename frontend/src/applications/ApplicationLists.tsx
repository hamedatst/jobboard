import { useState, type FormEvent } from "react";
import { LoadError, Pagination } from "../ListControls";
import { pageLink } from "../jobs/model";
import { useResource } from "../useResource";
import { getApplicants, getApplications, updateStatus } from "./api";
import { statuses, type Access, type Applicant, type Status } from "./model";
import { useApplicationAction } from "./useApplicationAction";

type ListProps = Access & { page: number };

function ApplicationHeading({
  title,
  date,
  status,
}: {
  title: string;
  date: string;
  status: Status;
}) {
  return (
    <div className="application-heading">
      <div>
        <h2>{title}</h2>
        <time dateTime={date}>
          Applied on {new Date(date).toLocaleDateString("en-GB", { dateStyle: "long" })}
        </time>
      </div>
      <span className={"posting-status " + status.toLowerCase()}>{status}</span>
    </div>
  );
}

export function MyApplications({ token, logout, page }: ListProps) {
  const path = pageLink("/me/applications", new URLSearchParams(), page);
  const { result, reload } = useResource(getApplications, path, token, logout);
  return (
    <>
      <h1>My applications</h1>
      {result.state === "loading" && <p role="status">Loading your applications…</p>}
      {result.state === "error" && <LoadError error={result.error} retry={reload} />}
      {result.state === "ready" && (
        <>
          {!result.data.items.length && (
            <div className="empty">
              <h2>
                {page > 1 ? "No applications on this page" : "You haven’t applied for any jobs yet"}
              </h2>
              {page === 1 && (
                <p>
                  <a href="#/jobs">Find jobs</a>
                </p>
              )}
            </div>
          )}
          {result.data.items.map((item) => (
            <article key={item.id} className="job-card" aria-label={item.job_title}>
              <ApplicationHeading
                title={item.job_title}
                date={item.created_at}
                status={item.status}
              />
            </article>
          ))}
          <Pagination data={result.data} path="#/me/applications" label="Application pages" />
        </>
      )}
    </>
  );
}

function ReviewCard({ item, token, logout }: Access & { item: Applicant }) {
  const { busy, error, run } = useApplicationAction(logout);
  const [saved, setSaved] = useState(item.status);
  const [choice, setChoice] = useState(item.status);
  const [message, setMessage] = useState("");
  const fieldId = "status-" + item.id;

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (choice === saved) return;
    setMessage("");
    const updated = await run((signal) => updateStatus(item.id, choice, token, signal));
    if (updated) {
      setSaved(updated.status);
      setMessage("Status updated to " + updated.status + ".");
    }
  }

  return (
    <article className="job-card review-card" aria-label={item.candidate_email}>
      <ApplicationHeading title={item.candidate_email} date={item.created_at} status={saved} />
      <h3>Cover letter</h3>
      <p className="description">{item.cover_letter}</p>
      {item.resume_url && (
        <a href={item.resume_url} target="_blank" rel="noopener noreferrer">
          View résumé (opens in a new tab)
        </a>
      )}
      <form className="management" onSubmit={save}>
        <div className="field">
          <label htmlFor={fieldId}>Application status</label>
          <select
            id={fieldId}
            value={choice}
            disabled={busy}
            onChange={(event) => {
              setChoice(event.target.value as Status);
              setMessage("");
            }}
          >
            {statuses.map((status) => (
              <option key={status}>{status}</option>
            ))}
          </select>
        </div>
        <button type="submit" disabled={busy || choice === saved}>
          {busy ? "Saving…" : "Save status"}
        </button>
      </form>
      {error && (
        <p role="alert">{error.status === 404 ? "Application unavailable." : error.message}</p>
      )}
      {message && (
        <p role="status" className="notice">
          {message}
        </p>
      )}
    </article>
  );
}

export function Applicants({ jobId, token, logout, page }: ListProps & { jobId: number }) {
  const path = pageLink(`/jobs/${jobId}/applications`, new URLSearchParams(), page);
  const { result, reload } = useResource(getApplicants, path, token, logout);
  return (
    <>
      <a className="back-link" href="#/employer/jobs">
        Back to my jobs
      </a>
      <h1>Applicants</h1>
      {result.state === "loading" && <p role="status">Loading applicants…</p>}
      {result.state === "error" && <LoadError error={result.error} retry={reload} />}
      {result.state === "ready" && (
        <>
          <div className="results-bar">
            <strong>{result.data.job_title}</strong>
            <span>
              {result.data.total} {result.data.total === 1 ? "application" : "applications"}
            </span>
          </div>
          {!result.data.items.length && (
            <div className="empty">
              <h2>{page > 1 ? "No applicants on this page" : "No applications yet"}</h2>
            </div>
          )}
          {result.data.items.map((item) => (
            <ReviewCard key={item.id} item={item} token={token} logout={logout} />
          ))}
          <Pagination
            data={result.data}
            path={`#/employer/jobs/${jobId}/applications`}
            label="Applicant pages"
          />
        </>
      )}
    </>
  );
}
