// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import { App } from '../App'

const job = {
  id: 'job-1',
  employer_id: 'owner',
  title: 'Systems designer',
  company_name: 'Studio',
  description: 'Build accessible web applications and interfaces.',
  location: 'Milan',
  work_mode: 'Remote',
  employment_type: 'Full-time',
  status: 'Published',
  created_at: '2026-01-03T11:00:00Z',
}
const letter = 'I have experience developing accessible interfaces.'
const record = {
  id: 'app-1',
  job_id: job.id,
  candidate_id: 'candidate',
  cover_letter: letter,
  resume_url: 'https://example.test/work',
  created_at: '2026-01-03T11:00:00Z',
  updated_at: '2026-01-03T11:00:00Z',
  status: 'Submitted',
}
const email = 'candidate@example.test'
const token = () => `head.${btoa(JSON.stringify({ exp: Date.now() / 1000 + 1800 }))}.signed`
function login() {
  sessionStorage.setItem('jobboard.accessToken', token())
}
function account(role: 'Employer' | 'Candidate') {
  return Response.json({ role, id: role === 'Employer' ? 'owner' : 'candidate', email })
}
function page(items: unknown[], extra: object = {}) {
  return Response.json({ items, page: 1, page_size: 10, total: items.length, ...extra })
}
function open(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  )
}
afterEach(() => {
  cleanup()
  sessionStorage.clear()
  vi.unstubAllGlobals()
})

it('returns a guest to their job after login, validates inputs, submits, and shows tracking', async () => {
  const accessToken = token()
  const writes: unknown[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn<typeof fetch>(async (path, init) => {
      if (path === '/api/auth/login') return Response.json({ access_token: accessToken })
      if (path === '/api/auth/me') return account('Candidate')
      if (path === '/api/jobs/job-1') return Response.json(job)
      expect(new Headers(init?.headers).get('authorization')).toBe(`Bearer ${accessToken}`)
      if (path === '/api/jobs/job-1/applications' && init?.method === 'POST') {
        writes.push(JSON.parse(String(init.body)))
        return Response.json(record, { status: 201 })
      }
      if (String(path).startsWith('/api/me/applications'))
        return page([{ ...record, job_title: job.title }])
      throw new Error('Unexpected request')
    }),
  )
  open('/jobs/job-1')
  fireEvent.click(await screen.findByRole('link', { name: 'Log in to apply' }))
  fireEvent.change(screen.getByLabelText('Email address'), { target: { value: email } })
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'sample-password' } })
  fireEvent.click(screen.getByRole('button', { name: 'Log in' }))
  const cover = await screen.findByLabelText<HTMLTextAreaElement>('Cover letter')
  fireEvent.input(cover, { target: { value: ' '.repeat(22) } })
  const submit = screen.getByRole('button', { name: 'Submit application' })
  fireEvent.click(submit)
  expect(cover.validity.customError).toBe(true)
  fireEvent.input(cover, { target: { value: letter } })
  const resume = screen.getByLabelText<HTMLInputElement>('Résumé URL (optional)')
  fireEvent.input(resume, { target: { value: 'ftp://example.test/resume' } })
  fireEvent.click(submit)
  expect(resume.validity.customError).toBe(true)
  expect(writes).toEqual([])
  fireEvent.input(resume, { target: { value: '' } })
  fireEvent.click(submit)
  expect(await screen.findByText('Application submitted.')).toBeTruthy()
  expect(await screen.findByText('Submitted', { selector: 'span' })).toBeTruthy()
  expect(screen.getByRole('heading', { name: job.title })).toBeTruthy()
  expect(writes).toEqual([{ cover_letter: letter, resume_url: null }])
})

it('marks both invalid application fields and focuses the first remaining error', async () => {
  login()
  const fetcher = vi.fn<typeof fetch>(async path => {
    if (path === '/api/auth/me') return account('Candidate')
    if (path === '/api/jobs/job-1') return Response.json(job)
    if (path === '/api/jobs/job-1/applications') return Response.json(record, { status: 201 })
    if (String(path).startsWith('/api/me/applications')) return page([])
    throw new Error('Unexpected request')
  })
  vi.stubGlobal('fetch', fetcher)
  open('/jobs/job-1')
  const cover = await screen.findByLabelText<HTMLTextAreaElement>('Cover letter')
  const resume = screen.getByLabelText<HTMLInputElement>('Résumé URL (optional)')
  const submit = screen.getByRole('button', { name: 'Submit application' })
  fireEvent.change(cover, { target: { value: 'short' } })
  fireEvent.change(resume, { target: { value: 'ftp://example.test/work' } })
  fireEvent.click(submit)
  expect(document.activeElement).toBe(cover)
  const letterError = screen.getByText('Enter a cover letter of 20 to 1,000 characters.')
  const urlError = screen.getByText('Use a complete HTTP or HTTPS URL.')
  for (const [field, error] of [[cover, letterError], [resume, urlError]]) {
    expect(field.getAttribute('aria-invalid')).toBe('true')
    expect(field.getAttribute('aria-describedby')?.split(' ')).toContain(error.id)
  }
  fireEvent.change(cover, { target: { value: 'still short' } })
  expect(cover.getAttribute('aria-invalid')).toBe('true')
  fireEvent.change(cover, { target: { value: letter } })
  expect(cover.getAttribute('aria-invalid')).toBeNull()
  expect(cover.getAttribute('aria-describedby')).toBe('letter-hint')
  expect(letterError.isConnected).toBe(false)
  fireEvent.click(submit)
  expect(document.activeElement).toBe(resume)
  expect(resume.getAttribute('aria-invalid')).toBe('true')
  expect(fetcher.mock.calls.some(([, init]) => init?.method === 'POST')).toBe(false)
  fireEvent.change(resume, { target: { value: record.resume_url } })
  expect(resume.getAttribute('aria-describedby')).toBe('resume-hint')
  expect(urlError.isConnected).toBe(false)
  fireEvent.click(submit)
  expect(await screen.findByText('Application submitted.')).toBeTruthy()
  expect(fetcher.mock.calls.filter(([, init]) => init?.method === 'POST')).toHaveLength(1)
})

it('restores the filtered second results page after candidate registration and login to apply', async () => {
  const filters = {
    'Job title or company': 'R&D Studio',
    Location: 'Mil',
    'Work mode': 'Remote',
    'Employment type': 'Full-time',
  }
  const results = '/api/jobs?q=R%26D+Studio&location=Mil&work_mode=Remote&employment_type=Full-time'
  const secondPage = results + '&page=2'
  const selected = { ...job, company_name: 'R&D Studio' }
  const firstTen = Array.from({ length: 10 }, (_, index) => ({
    ...selected, id: `first-${index}`, title: `Designer ${index}`,
  }))
  const fetcher = vi.fn<typeof fetch>(async (path) => {
    if (path === '/api/jobs?') return page(firstTen, { total: 13 })
    if (path === results) return page(firstTen, { total: 11 })
    if (path === secondPage) return page([selected], { page: 2, total: 11 })
    if (path === `/api/jobs/${selected.id}`) return Response.json(selected)
    if (path === '/api/auth/register' || path === '/api/auth/me') return account('Candidate')
    if (path === '/api/auth/login') return Response.json({ access_token: token() })
    throw new Error(`Unexpected request to ${path}`)
  })
  vi.stubGlobal('fetch', fetcher)
  open('/jobs')
  await screen.findByRole('heading', { name: '13 openings' })
  for (const [label, value] of Object.entries(filters)) {
    fireEvent.change(screen.getByLabelText(label), { target: { value } })
  }
  fireEvent.click(screen.getByRole('button', { name: 'Search jobs' }))
  await screen.findByRole('heading', { name: '11 openings' })
  fireEvent.click(screen.getByRole('link', { name: 'Next page' }))
  fireEvent.click(await screen.findByRole('link', { name: selected.title }))
  fireEvent.click(await screen.findByRole('link', { name: 'Log in to apply' }))
  fireEvent.click(screen.getByRole('link', { name: 'Create an account' }))
  fireEvent.click(screen.getByLabelText('Candidate'))
  fireEvent.change(screen.getByLabelText('Email address'), { target: { value: email } })
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'sample-password' } })
  fireEvent.click(screen.getByRole('button', { name: 'Create account' }))
  await screen.findByText('Account created. Log in with your password.')
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'sample-password' } })
  fireEvent.click(screen.getByRole('button', { name: 'Log in' }))
  await screen.findByLabelText('Cover letter')
  expect(screen.getByRole('heading', { name: selected.title })).toBeTruthy()
  fireEvent.click(screen.getByRole('link', { name: 'Back to jobs' }))

  await screen.findByRole('navigation', { name: 'Job results pages' })
  expect(fetcher.mock.lastCall?.[0]).toBe(secondPage)
  expect(screen.getByText('Page 2 of 2')).toBeTruthy()
  expect(screen.getByRole('heading', { name: '11 openings' })).toBeTruthy()
  expect(screen.getByRole('link', { name: selected.title })).toBeTruthy()
  for (const [label, value] of Object.entries(filters)) {
    expect(screen.getByLabelText(label)).toHaveProperty('value', value)
  }
})

it.each(['This job is closed', 'You have already applied for this job'])(
  'shows a submission conflict: %s',
  async (detail) => {
    login()
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async (path, init) => {
        if (path === '/api/auth/me') return account('Candidate')
        if (init?.method === 'POST') return Response.json({ detail }, { status: 409 })
        return Response.json(job)
      }),
    )
    open('/jobs/job-1')
    const cover = await screen.findByLabelText<HTMLTextAreaElement>('Cover letter')
    fireEvent.change(cover, { target: { value: letter } })
    fireEvent.click(screen.getByRole('button', { name: 'Submit application' }))
    expect((await screen.findByRole('alert')).textContent).toBe(detail + '.')
    expect(cover.value).toBe(letter)
  },
)

it('reviews a retained applicant from a closed posting and shows the saved status', async () => {
  login()
  let status = 'Submitted'
  vi.stubGlobal(
    'fetch',
    vi.fn<typeof fetch>(async (path, init) => {
      if (path === '/api/auth/me') return account('Employer')
      if (String(path).startsWith('/api/employer/jobs?'))
        return page([{ ...job, status: 'Closed' }])
      if (String(path).startsWith('/api/jobs/job-1/applications?'))
        return page([{ ...record, status, candidate_email: email }], { job_title: job.title })
      if (path === '/api/applications/app-1/status') {
        expect(init?.method).toBe('PATCH')
        status = JSON.parse(String(init?.body)).status
        return Response.json({ ...record, status })
      }
      throw new Error('Unexpected request')
    }),
  )
  open('/employer/jobs')
  fireEvent.click(await screen.findByRole('link', { name: /View applicants/ }))
  expect(await screen.findByRole('heading', { name: email })).toBeTruthy()
  expect(screen.getByText(letter)).toBeTruthy()
  expect(screen.getByRole('link', { name: /View résumé/ }).getAttribute('href')).toBe(
    record.resume_url,
  )
  for (const next of ['Reviewed', 'Rejected', 'Submitted']) {
    fireEvent.change(await screen.findByRole('combobox', { name: /Application status/ }), {
      target: { value: next },
    })
    fireEvent.click(screen.getByRole('button', { name: /Update status/ }))
    expect(await screen.findByText(next, { selector: '.review-status' })).toBeTruthy()
    expect(status).toBe(next)
  }
})

it('preserves the saved review status during an outage and lets the owner retry', async () => {
  login()
  vi.stubGlobal('fetch', vi.fn()
    .mockResolvedValueOnce(account('Employer'))
    .mockResolvedValueOnce(page([{ ...record, candidate_email: email }], { job_title: job.title }))
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(Response.json({ ...record, status: 'Reviewed' })))
  open('/employer/jobs/job-1/applications')
  const field = await screen.findByRole<HTMLSelectElement>('combobox', { name: /Application status/ })
  fireEvent.change(field, { target: { value: 'Reviewed' } })
  const save = screen.getByRole('button', { name: /Update status/ })
  fireEvent.click(save)
  expect((await screen.findByRole('alert')).textContent).toBe('Application services are unavailable. Try again.')
  expect(screen.getByText('Submitted', { selector: '.review-status' })).toBeTruthy()
  expect(field.value).toBe('Reviewed')
  fireEvent.click(save)
  expect(await screen.findByText('Reviewed', { selector: '.review-status' })).toBeTruthy()
  expect(screen.queryByRole('alert')).toBeNull()
})

it('clears private review data and requires login when a status update returns 401', async () => {
  login()
  vi.stubGlobal('fetch', vi.fn()
    .mockResolvedValueOnce(account('Employer'))
    .mockResolvedValueOnce(page([{ ...record, candidate_email: email }], { job_title: job.title }))
    .mockResolvedValueOnce(new Response(null, { status: 401 })))
  open('/employer/jobs/job-1/applications')
  fireEvent.change(await screen.findByRole('combobox', { name: /Application status/ }), {
    target: { value: 'Reviewed' },
  })
  fireEvent.click(screen.getByRole('button', { name: /Update status/ }))
  expect(await screen.findByRole('heading', { name: 'Log in' })).toBeTruthy()
  expect(sessionStorage.getItem('jobboard.accessToken')).toBeNull()
  expect(screen.queryByText(letter)).toBeNull()
})

it('shows paginated candidate tracking including empty and temporary error states', async () => {
  login()
  const fetch = vi.fn<typeof globalThis.fetch>(async (path) => {
    if (path === '/api/auth/me') return account('Candidate')
    if (String(path).endsWith('page=2')) return page([], { page: 2, total: 0 })
    return page([{ ...record, job_title: job.title }], { total: 11 })
  })
  let offline = true
  vi.stubGlobal('fetch', (path: string, init?: RequestInit) => {
    if (path.startsWith('/api/me/') && offline) {
      offline = false
      return Promise.resolve(new Response(null, { status: 503 }))
    }
    return fetch(path, init)
  })
  open('/me/applications')
  fireEvent.click(await screen.findByRole('button', { name: 'Try again' }))
  fireEvent.click(await screen.findByRole('link', { name: 'Next page' }))
  expect(await screen.findByText('You have not submitted any applications yet.')).toBeTruthy()
})

it('protects review and tracking routes and hides apply controls for employers', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn<typeof fetch>(async (path) =>
      path === '/api/auth/me' ? account('Candidate') : Response.json(job),
    ),
  )
  open('/me/applications')
  expect(await screen.findByRole('heading', { name: 'Log in' })).toBeTruthy()
  cleanup()
  login()
  open('/employer/jobs/job-1/applications')
  expect(await screen.findByRole('heading', { name: 'Employer access required' })).toBeTruthy()
  cleanup()
  const fetcher = vi.fn<typeof fetch>(async (path) =>
    path === '/api/auth/me' ? account('Employer') : Response.json(job),
  )
  vi.stubGlobal('fetch', fetcher)
  open('/me/applications')
  expect(await screen.findByRole('heading', { name: 'Candidate access required' })).toBeTruthy()
  cleanup()
  open('/jobs/job-1')
  await waitFor(() => expect(screen.getByRole('heading', { name: job.title })).toBeTruthy())
  expect(screen.queryByRole('button', { name: 'Submit application' })).toBeNull()
})
