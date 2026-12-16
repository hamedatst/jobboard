import { createClient } from '../shared/resourceApi'

export const workModes = ['Remote', 'Hybrid', 'On-site'] as const
export const employmentTypes = ['Full-time', 'Part-time', 'Internship'] as const

export type JobFields = {
  title: string
  company_name: string
  description: string
  location: string
  work_mode: (typeof workModes)[number]
  employment_type: (typeof employmentTypes)[number]
}
export type Job = JobFields & {
  id: string
  employer_id: string
  status: 'Published' | 'Closed'
  created_at: string
  updated_at: string
}
export type JobPage = { items: Job[]; total: number; page: number; page_size: number }

export const jobsRequest = createClient(
  {
    401: 'Log in again to manage your jobs.',
    403: 'You do not have permission to change this posting.',
    404: 'This posting is unavailable.',
    422: 'Check the values you entered and try again.',
  },
  'Job services are unavailable. Try again.',
)
