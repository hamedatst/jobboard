import type { FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { employmentTypes, workModes } from './api'

export function SearchForm({
  params,
  compact = false,
  apply,
}: {
  compact?: boolean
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
    <form
      className={compact ? 'search-form quick-search' : 'search-form'}
      role="search"
      onSubmit={search}
    >
      <label className="field">
        Job title or company
        <input type="search" name="q" defaultValue={params.get('q') ?? ''} />
      </label>
      <label className="field">
        Location
        <input name="location" defaultValue={params.get('location') ?? ''} />
      </label>
      {!compact && (
        <>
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
        </>
      )}
      <button>
        Search jobs{' '}
        <span className="arrow" aria-hidden="true">
          →
        </span>
      </button>
      {params.size > 0 && <Link to="/jobs">Clear filters</Link>}
    </form>
  )
}
