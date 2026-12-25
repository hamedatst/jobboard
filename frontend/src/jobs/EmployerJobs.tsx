import { Link, useLocation, useOutletContext, useSearchParams } from 'react-router-dom';
import { type EmployerAccess, loadJobs } from './api';
import { JobList, LoadState } from './JobList';
import { useJobResource } from './useJobResource';

export function EmployerJobs() {
  const access = useOutletContext<EmployerAccess>();
  const [query] = useSearchParams();
  const { state } = useLocation();
  const result = useJobResource('/employer/jobs?' + query, loadJobs, access);
  return <section className="jobs-page">
    <div className="page-heading"><h1>My job postings</h1><Link className="button-link" to="/employer/jobs/new">Create a job</Link></div>
    {state?.notice && <p className="notice" role="status">{state.notice}</p>}
    {result.data ? <JobList data={result.data} query={query} employer /> : <LoadState {...result} />}
  </section>;
}
