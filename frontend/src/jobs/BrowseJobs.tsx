import type { FormEvent } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import { employmentTypes, workModes, type JobPage } from './api'
import { LoadError, Pagination } from '../shared/ListControls'
import { JobMeta, PostedDate } from './components'
import { useJobs } from './useJobs'

function SearchForm({
  params,
  apply,
}: {
  params: URLSearchParams
  apply: (next: URLSearchParams) => void
}) {
  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const next = new URLSearchParams()
    for (const [key, value] of new FormData(event.currentTarget)) {
      if (typeof value === 'string' && value.trim()) next.set(key, value.trim())
    }
    apply(next)
  }
  return (
    <form className="search-form" role="search" onSubmit={search}>
      <label className="field">
        Job title or company
        <input type="search" name="q" defaultValue={params.get('q') ?? ''} />
      </label>
      <label className="field">
        Location
        <input name="location" defaultValue={params.get('location') ?? ''} />
      </label>
      <label className="field">
        Work mode
        <select name="work_mode" defaultValue={params.get('work_mode') ?? ''}>
          <option value="">All work modes</option>
          {workModes.map((mode) => (
            <option key={mode}>{mode}</option>
          ))}
        </select>
      </label>
      <label className="field">
        Employment type
        <select name="employment_type" defaultValue={params.get('employment_type') ?? ''}>
          <option value="">All types</option>
          {employmentTypes.map((type) => (
            <option key={type}>{type}</option>
          ))}
        </select>
      </label>
      <button>Search jobs</button>
      {params.size > 0 && <Link to="/jobs">Clear filters</Link>}
    </form>
  )
}

export function BrowseJobs() {
  const [params, setParams] = useSearchParams()
  const location = useLocation()
  const { result, reload } = useJobs<JobPage>(`/jobs?${params}`)
  return (
    <section className="jobs-page">
      <h1>Find a job</h1>
      <SearchForm key={params.toString()} params={params} apply={setParams} />
      {result.state === 'loading' && <p role="status">Loading jobs…</p>}
      {result.state === 'error' && <LoadError message={result.message} retry={reload} />}
      {result.state === 'ready' && (
        <>
          <div className="list-heading">
            <h2>
              {result.data.total} {result.data.total === 1 ? 'opening' : 'openings'}
            </h2>
            <span>Newest first</span>
          </div>
          {result.data.items.length === 0 && (
            <p className="job-message">
              {params.size
                ? 'No jobs on this page. Try changing your search.'
                : 'There are no published jobs yet.'}
            </p>
          )}
          <ul className="job-list">
            {result.data.items.map((job) => (
              <li key={job.id} className="job-card">
                <p className="company">{job.company_name}</p>
                <h3>
                  <Link to={`/jobs/${job.id}`} state={{ search: location.search }}>
                    {job.title}
                  </Link>
                </h3>
                <div className="card-footer">
                  <JobMeta job={job} />
                  <PostedDate job={job} />
                </div>
              </li>
            ))}
          </ul>
          <Pagination data={result.data} params={params} />
        </>
      )}
    </section>
  )
}
