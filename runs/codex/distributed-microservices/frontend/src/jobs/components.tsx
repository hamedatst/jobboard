import type { Job } from './api'

export function JobMeta({ job }: { job: Job }) {
  return (
    <ul className="job-meta" aria-label="Job details">
      <li>{job.location}</li>
      <li>{job.work_mode}</li>
      <li>{job.employment_type}</li>
    </ul>
  )
}

export function CompanyName({ name }: { name: string }) {
  return (
    <p className="company">
      <span className="company-mark" aria-hidden="true">
        {Array.from(name.trim())[0]}
      </span>
      {name}
    </p>
  )
}
