import { ArrowLeft, ArrowUpRight, CalendarDays, Files, Users } from "lucide-react";
import { EmptyState, Loading, Notice, StatusBadge } from "../Feedback";
import { useState, type FormEvent } from "react";
import { LoadError, Pagination } from "../ListControls";
import { pageLink } from "../jobs/model";
import { useResource } from "../useResource";
import { getApplicants, getApplications, updateStatus } from "./api";
import { statuses, type Access, type Applicant, type Status } from "./model";
import { useMutation } from "../useMutation";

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
          <CalendarDays size={16} aria-hidden="true" />
          Applied on {new Date(date).toLocaleDateString("en-GB", { dateStyle: "long" })}
        </time>
      </div>
      <StatusBadge value={status} />
    </div>
  );
}

export function MyApplications({ token, logout, page }: ListProps) {
  const path = pageLink("/me/applications", new URLSearchParams(), page);
  const { result, reload } = useResource(getApplications, path, token, logout);
  return (
    <>
      <div className="jobs-heading">
        <div>
          <h1>My applications</h1>
          <p>Track the status of each application, including jobs that have closed.</p>
        </div>
      </div>
      {result.state === "loading" && <Loading>Loading your applications…</Loading>}
      {result.state === "error" && <LoadError error={result.error} retry={reload} />}
      {result.state === "ready" && (
        <>
          {!result.data.items.length && (
            <EmptyState
              icon={Files}
              title={
                page > 1 ? "No applications on this page" : "You haven’t applied for any jobs yet"
              }
            >
              {page === 1 && (
                <a className="button" href="#/jobs">
                  Browse jobs
                </a>
              )}
            </EmptyState>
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
  const { busy, error, run, clearError } = useMutation(logout);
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
        <a className="resume-link" href={item.resume_url} target="_blank" rel="noopener noreferrer">
          View résumé <span className="sr-only">(opens in a new tab)</span>
          <ArrowUpRight size={17} aria-hidden="true" />
        </a>
      )}
      <form
        className="management"
        aria-label={"Review " + item.candidate_email}
        aria-busy={busy}
        onSubmit={save}
      >
        <div className="field">
          <label htmlFor={fieldId}>Application status</label>
          <select
            id={fieldId}
            value={choice}
            disabled={busy}
            onChange={(event) => {
              const next = statuses.find((status) => status === event.target.value);
              if (next) setChoice(next);
              clearError();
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
      {message && <Notice>{message}</Notice>}
    </article>
  );
}

export function Applicants({
  jobId,
  token,
  logout,
  page,
  jobsPage,
}: ListProps & { jobId: number; jobsPage: number }) {
  const filters = new URLSearchParams();
  if (jobsPage > 1) filters.set("jobs_page", String(jobsPage));
  const path = pageLink(`/jobs/${jobId}/applications`, new URLSearchParams(), page);
  const { result, reload } = useResource(getApplicants, path, token, logout);
  return (
    <>
      <a className="back-link" href={pageLink("#/employer/jobs", new URLSearchParams(), jobsPage)}>
        <ArrowLeft size={18} aria-hidden="true" />
        Back to my jobs
      </a>
      <h1>Applicants</h1>
      {result.state === "loading" && <Loading>Loading applicants…</Loading>}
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
            <EmptyState
              icon={Users}
              title={page > 1 ? "No applicants on this page" : "No applications yet"}
            />
          )}
          {result.data.items.map((item) => (
            <ReviewCard key={item.id} item={item} token={token} logout={logout} />
          ))}
          <Pagination
            data={result.data}
            path={`#/employer/jobs/${jobId}/applications`}
            label="Applicant pages"
            filters={filters}
          />
        </>
      )}
    </>
  );
}
