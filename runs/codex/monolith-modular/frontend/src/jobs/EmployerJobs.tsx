import { useNavigationState } from '../shared/useNavigationState';
import { ResultsRegion } from '../shared/ResultsRegion';
import { LoadState } from '../shared/LoadState';
import { type SessionAccess } from '../shared/api';
import { Link, useOutletContext, useSearchParams } from 'react-router-dom';
import { loadJobs } from './api';
import { JobList } from './JobList';
import { useResource } from '../shared/useResource';

export function EmployerJobs() {
  const access = useOutletContext<SessionAccess>();
  const [query] = useSearchParams();
  const state = useNavigationState();
  const result = useResource('/employer/jobs?' + query, loadJobs, access);
  return <section className="jobs-page">
    <div className="page-heading"><h1>My job postings</h1><Link className="button-link" to="/employer/jobs/new">Create a job</Link></div>
    {state.notice && <p className="notice" role="status">{state.notice}</p>}
    <ResultsRegion label="Your postings">
      {result.data ? <JobList data={result.data} query={query} employer /> : <LoadState {...result} />}
    </ResultsRegion>
  </section>;
}
