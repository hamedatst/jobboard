import { CalendarDate } from '../shared/CalendarDate';
import { useNavigationState } from '../shared/useNavigationState';
import type { ReactNode } from 'react';
import { ApplicationForm } from '../applications/ApplicationForm';
import type { SessionAccess } from '../shared/api';
import { LoadState } from '../shared/LoadState';
import { Link, useParams } from 'react-router-dom';
import { loadJob } from './api';
import { JobMeta } from './JobList';
import { useResource } from '../shared/useResource';

export function JobDetails({ guest, candidateAccess, children }: { guest: boolean; candidateAccess?: SessionAccess; children?: ReactNode }) {
  const { id } = useParams();
  const state = useNavigationState();
  const result = useResource('/jobs/' + encodeURIComponent(id ?? ''), loadJob);
  const job = result.data;
  return <section className="job-detail">
    <Link className="back-link" to={{ pathname: '/jobs', search: state.listSearch }}>Back to jobs</Link>
    {job ? <><article className="panel">
      <p className="company">{job.company_name}</p><h1>{job.title}</h1>
      <JobMeta job={job} /><p>Posted <CalendarDate value={job.created_at} /></p>
      <h2>Job description</h2><p className="description">{job.description}</p>
      {guest && <Link className="button-link" to="/login" state={{ returnToJob: job.id, listSearch: state.listSearch }}>Log in to apply</Link>}
    </article>
    {children}
    {candidateAccess && <ApplicationForm key={job.id} jobId={job.id} access={candidateAccess} />}
    </> : <><h1>Job details</h1><LoadState {...result} loading="Loading job details…" /></>}
  </section>;
}
