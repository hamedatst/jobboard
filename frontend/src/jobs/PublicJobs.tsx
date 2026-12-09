import { BriefcaseBusiness, ListFilter, X } from "lucide-react";
import { EmptyState, Loading } from "../Feedback";
import { LoadError, Pagination } from "../ListControls";
import { useResource } from "../useResource";
import { getJobs } from "./api";
import { JobSummary } from "./JobSummary";
import { pageLink, pageNumber, searchParams } from "./model";
import SearchForm from "./SearchForm";

export default function PublicJobs({ params }: { params: URLSearchParams }) {
  const filters = searchParams(params);
  const page = pageNumber(params);
  const { result, reload } = useResource(getJobs, pageLink("/jobs", filters, page));
  const searching = filters.size > 0;
  const emptyTitle =
    page > 1 ? "No jobs on this page" : searching ? "No matching jobs" : "No open jobs yet";

  return (
    <>
      <div className="search-heading">
        <div className="container">
          <h1>
            Find your <span>next job</span>
          </h1>
          <p>Explore open roles and apply directly to employers.</p>
        </div>
      </div>
      <SearchForm filters={filters} reload={reload} />
      <section className="container results" aria-label="Job results">
        <div className="results-bar">
          {result.state === "loading" && <Loading>Loading jobs…</Loading>}
          {result.state === "ready" && (
            <div className="results-meta" role="status">
              <strong>
                {result.data.total} {result.data.total === 1 ? "job" : "jobs"}
              </strong>
              <span className="sort-order">
                <ListFilter size={17} aria-hidden="true" />
                Newest first
              </span>
            </div>
          )}
          {searching && (
            <a className="clear" href="#/jobs">
              <X size={16} aria-hidden="true" />
              Clear filters
            </a>
          )}
        </div>
        {result.state === "error" && <LoadError error={result.error} retry={reload} />}
        {result.state === "ready" && (
          <>
            {!result.data.items.length && (
              <EmptyState title={emptyTitle} icon={searching ? undefined : BriefcaseBusiness}>
                {page === 1 && (
                  <p>
                    {searching
                      ? "Try a different title or remove a filter to see more jobs."
                      : "New postings will appear here as soon as employers publish them."}
                  </p>
                )}
              </EmptyState>
            )}
            {result.data.items.map((job) => (
              <article className="job-card public-job" key={job.id}>
                <JobSummary job={job} href={pageLink("#/jobs/" + job.id, filters, page)} />
              </article>
            ))}
            <Pagination data={result.data} path="#/jobs" filters={filters} />
          </>
        )}
      </section>
    </>
  );
}
