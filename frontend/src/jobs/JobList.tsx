import { CalendarDate } from '../shared/CalendarDate';
import { StatusBadge } from '../shared/StatusBadge';
import { Pagination } from '../shared/Pagination';
import { Link } from 'react-router-dom';
import { type Job, type JobPage } from './api';

export function JobMeta({ job }: { job: Job }) {
  return <ul className="job-meta" aria-label="Job information">
    <li>{job.location}</li><li>{job.work_mode}</li><li>{job.employment_type}</li>
  </ul>;
}

interface Props { data: JobPage; query: URLSearchParams; employer?: boolean }
export function JobList({ data, query, employer }: Props) {
  const { items, total, page, page_size: size } = data;
  const state = { listSearch: query.toString() };
  const filtered = ['q', 'location', 'work_mode', 'employment_type'].some(key => query.has(key));
  return <>
    <div className="results-heading">
      <h2 aria-live="polite">{total} {total === 1 ? 'posting' : 'postings'}</h2>
      {total > 0 && <span>Newest first</span>}
    </div>
    {items.length > 0 ? <ul className="postings">
      {items.map(job => <li key={job.id} className={employer ? 'job-card panel' : 'job-card public-card panel'}>
        <div className="card-top"><span className="company">{job.company_name}</span>
          {employer && <StatusBadge value={job.status} />}
        </div>
        <h3><Link to={employer ? '/employer/jobs/' + job.id + '/edit' : '/jobs/' + job.id} state={state}>{job.title}</Link></h3>
        <JobMeta job={job} />
        <div className="card-foot"><span>Posted <CalendarDate value={job.created_at} /></span>
          {employer && <div className="form-actions"><Link to={'/employer/jobs/' + job.id + '/applicants'} state={state}
            aria-label={'View applicants for ' + job.title}>View applicants</Link><Link to={'/employer/jobs/' + job.id + '/edit'} state={state}
            aria-label={'Edit ' + job.title}>Edit</Link></div>}
        </div>
      </li>)}
    </ul> : <p className="panel">{page > 1 ? 'There are no postings on this page.' :
      employer ? 'Your published and closed postings will appear here.' :
      filtered ? 'No published jobs match this search.' : 'No jobs have been published yet.'}</p>}
    <Pagination page={page} size={size} total={total} query={query} label="Posting pages" />
  </>;
}
