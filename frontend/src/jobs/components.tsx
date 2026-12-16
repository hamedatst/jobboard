import { Link } from 'react-router-dom'
import type { Job, JobPage } from './api'

export function JobMeta({ job }: { job: Job }) {
  return (
    <ul className="job-meta" aria-label="Job details">
      <li>{job.location}</li>
      <li>{job.work_mode}</li>
      <li>{job.employment_type}</li>
    </ul>
  )
}

export function PostedDate({ job }: { job: Job }) {
  return (
    <time dateTime={job.created_at}>
      {new Date(job.created_at).toLocaleDateString(undefined, {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      })}
    </time>
  )
}

export function LoadError({ message, retry }: { message: string; retry: () => void }) {
  return (
    <div className="job-message">
      <p role="alert">{message}</p>
      <button className="secondary" onClick={retry}>
        Try again
      </button>
    </div>
  )
}

export function Pagination({ data, params }: { data: JobPage; params: URLSearchParams }) {
  const pages = Math.max(1, Math.ceil(data.total / data.page_size))
  if (pages === 1 && data.page === 1) return null
  function url(page: number) {
    const next = new URLSearchParams(params)
    next.set('page', String(page))
    return `?${next}`
  }
  return (
    <nav className="pagination" aria-label="Job results pages">
      {data.page > 1 && <Link to={url(Math.min(pages, data.page - 1))}>Previous page</Link>}
      <span>
        Page {data.page} of {pages}
      </span>
      {data.page < pages && <Link to={url(data.page + 1)}>Next page</Link>}
    </nav>
  )
}
