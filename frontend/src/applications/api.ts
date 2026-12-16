import { createClient } from '../shared/resourceApi'

export const statuses = ['Submitted', 'Reviewed', 'Rejected'] as const
export type Status = (typeof statuses)[number]
export type Application = {
  id: string
  job_id: string
  candidate_id: string
  cover_letter: string
  resume_url: string | null
  status: Status
  created_at: string
  updated_at: string
}
export type TrackedApplication = Application & { job_title: string }
export type Applicant = Application & { candidate_email: string }
export type Page<T> = { items: T[]; page: number; page_size: number; total: number }

export const applicationRequest = createClient(
  {
    401: 'Log in again to continue.',
    403: 'You do not have access to these applications.',
    404: 'This posting or application is unavailable.',
    409: 'The application could not be submitted.',
    422: 'Check the application details and try again.',
  },
  'Application services are unavailable. Try again.',
  ['This job is closed', 'You have already applied for this job'],
)

export function isResumeUrl(value: string) {
  if (
    !/^https?:\/\/[^/?#]/i.test(value) ||
    /[\s\\\u0000-\u001f\u007f]|%(?![a-fA-F0-9]{2})/.test(value)
  )
    return false
  try {
    return Boolean(new URL(value).hostname)
  } catch {
    return false
  }
}
