import { LoadError, LoadingMessage } from '../shared/Feedback'
import { Pagination } from '../shared/Pagination'
import { RecordDate } from '../shared/RecordMeta'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import type { JobPage } from './api'
import { SearchForm } from './SearchForm'
import { CompanyName, JobMeta } from './components'
import { useJobs } from './useJobs'

export function BrowseJobs() {
  const [params, setParams] = useSearchParams()
  const location = useLocation()
  const { result, reload } = useJobs<JobPage>(`/jobs?${params}`)
  const hasFilters = ['q', 'location', 'work_mode', 'employment_type'].some((key) =>
    params.has(key),
  )
  const emptyMessage = hasFilters
    ? 'No jobs match these filters. Try another location or work mode.'
    : 'There are no published jobs yet.'
  return (
    <section className="jobs-page browse-page">
      <div className="browse-heading">
        <h1>Find a job</h1>
      </div>
      <div className="browse-layout">
        <SearchForm key={params.toString()} params={params} apply={setParams} />
        <div className="results-column">
          {result.state === 'loading' && <LoadingMessage>Loading jobs…</LoadingMessage>}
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
                  {result.data.total > 0 ? 'No openings on this page.' : emptyMessage}
                </p>
              )}
              <ul className="job-list">
                {result.data.items.map((job) => (
                  <li key={job.id} className="job-card">
                    <CompanyName name={job.company_name} />
                    <h3>
                      <Link to={`/jobs/${job.id}`} state={{ search: location.search }}>
                        {job.title}
                      </Link>
                    </h3>
                    <div className="card-footer">
                      <JobMeta job={job} />
                      <RecordDate value={job.created_at} />
                    </div>
                  </li>
                ))}
              </ul>
              <Pagination data={result.data} params={params} />
            </>
          )}
        </div>
      </div>
    </section>
  )
}
