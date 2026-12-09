import type { FormEvent } from "react";
import ApplicationForm from "../applications/ApplicationForm";
import type { AuthState } from "../accounts/session";
import { LoadError, Pagination } from "../ListControls";
import { getJob, getJobs } from "./api";
import { JobSummary, JobTags } from "./JobSummary";
import { employmentTypes, pageLink, pageNumber, searchParams, workModes } from "./model";
import { useResource } from "../useResource";

export function PublicJobs({ params }: { params: URLSearchParams }) {
  const filters = searchParams(params);
  const page = pageNumber(params);
  const { result, reload } = useResource(getJobs, pageLink("/jobs", filters, page));

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = searchParams(new FormData(event.currentTarget));
    const target = pageLink("#/jobs", values, 1);
    if (window.location.hash === target) reload();
    else window.location.hash = target;
  }

  return (
    <>
      <h1>Find a job</h1>
      <form className="search-panel" onSubmit={search} role="search">
        <label>
          Job title or company
          <input name="q" type="search" defaultValue={filters.get("q") ?? ""} />
        </label>
        <label>
          Location
          <input name="location" type="search" defaultValue={filters.get("location") ?? ""} />
        </label>
        <label>
          Work mode
          <select name="work_mode" defaultValue={filters.get("work_mode") ?? ""}>
            <option value="">Any mode</option>
            {workModes.map((mode) => (
              <option key={mode}>{mode}</option>
            ))}
          </select>
        </label>
        <label>
          Employment type
          <select name="employment_type" defaultValue={filters.get("employment_type") ?? ""}>
            <option value="">Any type</option>
            {employmentTypes.map((type) => (
              <option key={type}>{type}</option>
            ))}
          </select>
        </label>
        <button type="submit">Search</button>
      </form>
      <div className="results-bar">
        <span role="status">
          {result.state === "loading" && "Loading jobs…"}
          {result.state === "ready" && (
            <>
              {result.data.total} {result.data.total === 1 ? "job" : "jobs"} · Newest first
            </>
          )}
        </span>
        {filters.size > 0 && <a href="#/jobs">Clear filters</a>}
      </div>
      {result.state === "error" && <LoadError error={result.error} retry={reload} />}
      {result.state === "ready" && (
        <>
          {result.data.items.length === 0 && (
            <div className="empty">
              <h2>
                {page > 1
                  ? "No jobs on this page"
                  : filters.size
                    ? "No matching jobs"
                    : "No open jobs yet"}
              </h2>
              {filters.size > 0 && <p>Try a shorter search or clear the filters.</p>}
            </div>
          )}
          {result.data.items.map((job) => (
            <article className="job-card" key={job.id}>
              <JobSummary job={job} href={pageLink("#/jobs/" + job.id, filters, page)} />
            </article>
          ))}
          <Pagination data={result.data} path="#/jobs" filters={filters} />
        </>
      )}
    </>
  );
}

type DetailProps = {
  id: number;
  params: URLSearchParams;
  state: AuthState;
  loginHref: string;
  logout: (message: string) => void;
};

export function JobDetail({ id, params, state, loginHref, logout }: DetailProps) {
  const { result, reload } = useResource(getJob, "/jobs/" + id);
  const job = result.state === "ready" ? result.data : null;
  return (
    <>
      <a className="back-link" href={pageLink("#/jobs", searchParams(params), pageNumber(params))}>
        Back to jobs
      </a>
      {result.state === "loading" && <p role="status">Loading job…</p>}
      {result.state === "error" && <LoadError error={result.error} retry={reload} />}
      {job && (
        <article className="job-card job-detail">
          <h1>{job.title}</h1>
          <p>
            {job.company_name} · {job.location}
          </p>
          <JobTags job={job} />
          <p>
            Posted{" "}
            <time dateTime={job.created_at}>
              {new Date(job.created_at).toLocaleDateString("en-GB", { dateStyle: "long" })}
            </time>
          </p>
          <h2>Job description</h2>
          <p className="description">{job.description}</p>
        </article>
      )}
      {job && state.kind === "guest" && (
        <p>
          <a href={loginHref}>Log in as a candidate to apply</a>
        </p>
      )}
      {job && state.kind === "signedIn" && state.user.role === "Candidate" && (
        <ApplicationForm jobId={job.id} token={state.session.token} logout={logout} />
      )}
    </>
  );
}
