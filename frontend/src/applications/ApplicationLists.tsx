import { useNavigationState } from '../shared/useNavigationState';
import { StatusBadge } from '../shared/StatusBadge';
import { ResultsRegion } from '../shared/ResultsRegion';
import { Link, useOutletContext, useParams, useSearchParams } from 'react-router-dom';
import { type SessionAccess } from '../shared/api';
import { LoadState } from '../shared/LoadState';
import { Pagination } from '../shared/Pagination';
import { useResource } from '../shared/useResource';
import { loadApplicants, loadTracking } from './api';
import { ApplicantCard, SubmittedDate } from './ApplicantCard';

export function MyApplications() {
  const access = useOutletContext<SessionAccess>();
  const state = useNavigationState();
  const [query] = useSearchParams();
  const result = useResource('/me/applications?' + query, loadTracking, access);
  const page = result.data;
  return <section className="jobs-page">
    <h1>My applications</h1>
    {state.submitted && <p role="status" className="notice">Application submitted.</p>}
    <ResultsRegion label="Your applications">
      {page ? <>
        {page.items.length ? <ul className="postings applications-list">
          {page.items.map(item => <li className="panel" key={item.id}>
            <div className="card-top"><h2>{item.job_title}</h2><StatusBadge value={item.status} /></div>
            <SubmittedDate date={item.created_at} />
          </li>)}
        </ul> : <div className="panel"><p>{page.total ? 'No applications on this page.' : 'You haven’t submitted any applications yet.'}</p>
          <Link to="/jobs">Find jobs</Link></div>}
        <Pagination page={page.page} size={page.page_size} total={page.total} query={query} label="Application pages" />
      </> : <LoadState {...result} loading="Loading applications…" />}
    </ResultsRegion>
  </section>;
}

export function JobApplicants() {
  const { id } = useParams();
  const state = useNavigationState();
  const [query] = useSearchParams();
  const access = useOutletContext<SessionAccess>();
  const result = useResource('/jobs/' + encodeURIComponent(id ?? '') + '/applications?' + query, loadApplicants, access);
  const page = result.data;
  return <section className="jobs-page">
    <Link className="back-link" to={{ pathname: '/employer/jobs', search: state.listSearch }}>Back to my postings</Link>
    <h1>Applicants</h1>
    <ResultsRegion label="Applications for this posting">
      {page ? <>
        <div className="results-heading"><h2>{page.job_title}</h2><span>{page.total} {page.total === 1 ? 'application' : 'applications'}</span></div>
        {page.items.length ? <ul className="postings">
          {page.items.map(item => <li key={item.id + ':' + item.updated_at}><ApplicantCard applicant={item} access={access} /></li>)}
        </ul> : <p className="panel">{page.total ? 'No applicants on this page.' : 'No applications for this job yet.'}</p>}
        <Pagination page={page.page} size={page.page_size} total={page.total} query={query} label="Applicant pages" />
      </> : <LoadState {...result} loading="Loading applicants…" />}
    </ResultsRegion>
  </section>;
}
