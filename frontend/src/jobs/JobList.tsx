import { Pagination } from '../shared/Pagination';
import { Link } from 'react-router-dom';
import { type Job, type JobPage } from './api';

export function JobMeta({ job }: { job: Job }) {
  return <ul className="job-meta" aria-label="Job information">
    <li>{job.location}</li><li>{job.work_mode}</li><li>{job.employment_type}</li>
  </ul>;
}

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });
export function PostedDate({ job }: { job: Job }) {
  return <time dateTime={job.created_at}>{dateFormat.format(new Date(job.created_at))}</time>;
}

interface Props { data: JobPage; query: URLSearchParams; employer?: boolean }
export function JobList({ data, query, employer }: Props) {
  const { items, total, page, page_size: size } = data;
  const state = { listSearch: query.toString() };
  return <>
    <div className="results-heading">
      <h2 aria-live="polite">{total} {total === 1 ? 'posting' : 'postings'}</h2>
      {total > 0 && <span>Newest first</span>}
    </div>
    {items.length > 0 ? <ul className="postings">
      {items.map(job => <li key={job.id} className="job-card panel">
        <div className="card-top"><span className="company">{job.company_name}</span>
          {employer && <span className="job-status">{job.status}</span>}
        </div>
        <h3><Link to={employer ? '/employer/jobs/' + job.id + '/edit' : '/jobs/' + job.id} state={state}>{job.title}</Link></h3>
        <JobMeta job={job} />
        <div className="card-foot"><span>Posted <PostedDate job={job} /></span>
          {employer && <div className="form-actions"><Link to={'/employer/jobs/' + job.id + '/applicants'} state={state}
            aria-label={'View applicants for ' + job.title}>View applicants</Link><Link to={'/employer/jobs/' + job.id + '/edit'} state={state}
            aria-label={'Edit ' + job.title}>{job.status === 'Published' ? 'Edit or close posting' : 'Edit posting'}</Link></div>}
        </div>
      </li>)}
    </ul> : <p className="panel">{page > 1 ? 'There are no postings on this page.' :
      employer ? 'Your published and closed postings will appear here.' :
      'No published jobs match this search.'}</p>}
    <Pagination page={page} size={size} total={total} query={query} label="Posting pages" />
  </>;
}
