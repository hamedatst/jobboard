import { useState } from "react";
import { protectedRequest } from "./auth";
import { employmentTypes, postingDate, workModes, type JobPage } from "./jobs";
import { errorMessage, useResource } from "./useResource";

function SearchForm({ query }: { query: URLSearchParams }) {
  function selectedFilter(name: string, choices: string[]) {
    const value = query.get(name)?.trim().toLowerCase();
    return choices.find(choice => choice.toLowerCase() === value) ?? "";
  }
  return <form className="search-form" method="get" action="/jobs">
    <label>Title or company<input type="search" name="q" defaultValue={query.get("q") ?? ""} /></label>
    <label>Location<input type="search" name="location" defaultValue={query.get("location") ?? ""} /></label>
    <label>Work mode<select name="work_mode" defaultValue={selectedFilter("work_mode", workModes)}>
      <option value="">All work modes</option>{workModes.map(mode => <option key={mode}>{mode}</option>)}
    </select></label>
    <label>Employment type<select name="employment_type" defaultValue={selectedFilter("employment_type", employmentTypes)}>
      <option value="">All types</option>{employmentTypes.map(type => <option key={type}>{type}</option>)}
    </select></label>
    <label>Sort by<select name="sort" defaultValue={query.get("sort") ?? "newest"}>
      <option value="newest">Newest first</option><option value="oldest">Oldest first</option>
    </select></label>
    <div className="actions"><button type="submit" className="primary">Search</button><a href="/jobs">Clear filters</a></div>
  </form>;
}

function Pagination({ result }: { result: JobPage }) {
  function pageUrl(page: number) {
    const url = new URL(location.href);
    url.searchParams.set("page", String(page));
    return url.pathname + url.search;
  }
  if (result.total_pages < 2 && result.page === 1) return null;
  return <nav className="pagination" aria-label="Pagination">
    {result.page > 1 && <a href={pageUrl(Math.max(1, Math.min(result.page - 1, result.total_pages)))}>Previous</a>}
    {result.items.length > 0 && <span>Page {result.page} of {result.total_pages}</span>}
    {result.page < result.total_pages && <a href={pageUrl(result.page + 1)}>Next</a>}
  </nav>;
}

function CloseJob({ id }: { id: number }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function close() {
    setBusy(true);
    setError("");
    try {
      await protectedRequest(`jobs/${id}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status: "Closed" }),
      });
      location.reload();
    } catch (reason) {
      setError(errorMessage(reason));
      setBusy(false);
    }
  }
  return <>
    <button onClick={close} disabled={busy}>Close job</button>
    {error && <span role="alert">{error}</span>}
  </>;
}

export function JobList({ employer = false }: { employer?: boolean }) {
  const query = new URLSearchParams(location.search);
  const endpoint = employer ? "employer/jobs" : "jobs";
  const { data, error } = useResource<JobPage>(`${endpoint}?${query}`, employer);
  return <main className="jobs-page">
    <div className="page-heading">
      <h1>{employer ? "Manage jobs" : "Browse jobs"}</h1>
      {employer && <a className="button-link primary" href="/employer/jobs/new">Create job</a>}
    </div>
    {!employer && <SearchForm query={query} />}
    {error && <p role="alert">{error}</p>}
    {!data && !error && <p role="status">Loading jobs…</p>}
    {data && <>
      <p className="result-count">{data.total} {data.total === 1 ? "job" : "jobs"}</p>
      {data.items.length === 0 && <section>{employer ? "No postings on this page." : "No matching jobs on this page."}</section>}
      <ul className="job-list">{data.items.map(job => <li key={job.id}>
        <article>
          <h2><a href={`/jobs/${job.id}`}>{job.title}</a></h2>
          <p className="company">{job.company_name}</p>
          <p>{[job.location, job.work_mode, job.employment_type].join(" · ")}</p>
          <div className="job-footer">
            <time dateTime={job.created_at}>Posted {postingDate(job)}</time>
            {employer && <div className="actions">
              <strong>{job.status}</strong><a href={`/employer/jobs/${job.id}/edit`}>Edit job</a>
              {job.status === "Published" && <CloseJob id={job.id} />}
            </div>}
          </div>
        </article>
      </li>)}</ul>
      <Pagination result={data} />
    </>}
  </main>;
}
