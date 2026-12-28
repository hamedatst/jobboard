import { ResultsRegion } from '../shared/ResultsRegion';
import { LoadState } from '../shared/LoadState';
import { type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { employmentTypes, loadJobs, workModes } from './api';
import { JobList } from './JobList';
import { useResource } from '../shared/useResource';

export function BrowseJobs() {
  const [query, setQuery] = useSearchParams();
  const result = useResource('/jobs?' + query, loadJobs);
  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next = new URLSearchParams();
    for (const [field, raw] of new FormData(event.currentTarget)) {
      const value = String(raw).trim();
      if (value) next.set(field, value);
    }
    setQuery(next);
  }
  return <section className="jobs-page">
    <div className="search-masthead"><h1>Find a job</h1></div>
    <form className="panel search-panel" role="search" onSubmit={search} key={query.toString()}>
      <div className="filter-grid">
        <label className="field">Job title or company<input type="search" name="q" defaultValue={query.get('q') ?? ''} /></label>
        <label className="field">Location<input name="location" defaultValue={query.get('location') ?? ''} /></label>
        <label className="field">Work mode<select name="work_mode" defaultValue={query.get('work_mode') ?? ''}>
          <option value="">All work modes</option>{workModes.map(mode => <option key={mode}>{mode}</option>)}
        </select></label>
        <label className="field">Employment type<select name="employment_type" defaultValue={query.get('employment_type') ?? ''}>
          <option value="">All employment types</option>{employmentTypes.map(type => <option key={type}>{type}</option>)}
        </select></label>
      </div>
      <div className="form-actions"><button>Search jobs</button>{query.size > 0 && <Link to="/jobs">Clear filters</Link>}</div>
    </form>
    <ResultsRegion label="Job search results">
      {result.data ? <JobList data={result.data} query={query} /> : <LoadState {...result} />}
    </ResultsRegion>
  </section>;
}
