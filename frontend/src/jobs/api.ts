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

export class JobsError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message)
  }
}

export async function jobsRequest<T>(
  path: string,
  token: string | null,
  signal: AbortSignal,
  init: RequestInit = {},
): Promise<T> {
  const headers = new Headers()
  if (token) headers.set('Authorization', `Bearer ${token}`)
  if (init.body) headers.set('Content-Type', 'application/json')
  const response = await fetch(`/api${path}`, {
    ...init,
    headers,
    cache: 'no-store',
    signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]),
  })
  if (!response.ok) {
    const messages: Record<number, string> = {
      401: 'Log in again to manage your jobs.',
      403: 'You do not have permission to change this posting.',
      404: 'This posting is unavailable.',
      422: 'Check the values you entered and try again.',
    }
    throw new JobsError(
      response.status,
      messages[response.status] ?? 'Job services are unavailable. Try again.',
    )
  }
  return response.json()
}

export function failureMessage(cause: unknown) {
  return cause instanceof JobsError ? cause.message : 'Unable to reach JobBoard. Please try again.'
}
