// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import { App } from '../App'
import type { Job } from './api'

const job: Job = {
  id: 'a0f82074-c90f-4d3e-98b7-a27ebed13431',
  employer_id: 'owner',
  title: 'Design engineer',
  company_name: 'Studio',
  location: 'Milan',
  work_mode: 'Remote',
  employment_type: 'Full-time',
  description: 'Build accessible web interfaces for our customers.',
  status: 'Published',
  created_at: '2026-01-03T11:00:00Z',
  updated_at: '2026-01-03T11:00:00Z',
}

function page(items: Job[], total = items.length, number = 1) {
  return Response.json({ items, page: number, page_size: 10, total })
}
function open(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  )
}
function signIn() {
  const token = `header.${btoa(JSON.stringify({ exp: Date.now() / 1000 + 1800 }))}.signature`
  sessionStorage.setItem('jobboard.accessToken', token)
  return token
}
function account(role = 'Employer') {
  return Response.json({ id: 'owner', email: 'account@example.test', role })
}
afterEach(() => {
  cleanup()
  sessionStorage.clear()
  vi.unstubAllGlobals()
})

it('searches with combined filters, pages through results, and returns from details with filters intact', async () => {
  const fetch = vi.fn<typeof globalThis.fetch>(async (path) => {
    const url = new URL(String(path), 'http://example.test')
    if (url.pathname === `/api/jobs/${job.id}`) return Response.json(job)
    if (!url.searchParams.get('q')) return page([])
    return page([job], 11, Number(url.searchParams.get('page') ?? 1))
  })
  vi.stubGlobal('fetch', fetch)
  open('/jobs')
  expect(await screen.findByText('There are no published jobs yet.')).toBeTruthy()
  fireEvent.change(screen.getByLabelText('Job title or company'), { target: { value: 'Studio' } })
  fireEvent.change(screen.getByLabelText('Location'), { target: { value: 'mil' } })
  fireEvent.change(screen.getByLabelText('Work mode'), { target: { value: 'Remote' } })
  fireEvent.change(screen.getByLabelText('Employment type'), { target: { value: 'Full-time' } })
  fireEvent.click(screen.getByRole('button', { name: 'Search jobs' }))
  fireEvent.click(await screen.findByRole('link', { name: 'Next page' }))
  expect(await screen.findByText('Page 2 of 2')).toBeTruthy()
  fireEvent.click(screen.getByRole('link', { name: job.title }))
  expect(await screen.findByText(job.description)).toBeTruthy()
  fireEvent.click(screen.getByRole('link', { name: 'Back to jobs' }))
  expect(await screen.findByText('Page 2 of 2')).toBeTruthy()
  expect(fetch.mock.lastCall?.[0]).toBe(
    '/api/jobs?q=Studio&location=mil&work_mode=Remote&employment_type=Full-time&page=2',
  )
  fireEvent.click(screen.getByRole('link', { name: 'Clear filters' }))
  expect(await screen.findByText('There are no published jobs yet.')).toBeTruthy()
})

it('publishes a job, saves only changed fields and confirms closure', async () => {
  const token = signIn()
  const fields = {
    title: job.title,
    company_name: job.company_name,
    location: job.location,
    description: job.description,
    work_mode: job.work_mode,
    employment_type: job.employment_type,
  }
  let saved: Job = { ...job }
  const writes: object[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn<typeof globalThis.fetch>(async (path, init) => {
      if (path === '/api/auth/me') return account()
      expect(new Headers(init?.headers).get('authorization')).toBe(`Bearer ${token}`)
      if (init?.body) {
        const changes = JSON.parse(String(init.body))
        writes.push(changes)
        saved = { ...saved, ...changes }
        return Response.json(saved, { status: init.method === 'POST' ? 201 : 200 })
      }
      return String(path).startsWith('/api/employer/jobs') ? page([saved]) : Response.json(saved)
    }),
  )
  open('/employer/jobs/new')
  const title = await screen.findByLabelText('Job title')
  fireEvent.change(title, { target: { value: job.title } })
  for (const [label, value] of [
    ['Company name', job.company_name],
    ['Location', job.location],
    ['Job description', job.description],
    ['Work mode', job.work_mode],
    ['Employment type', job.employment_type],
  ])
    fireEvent.change(screen.getByLabelText(label), { target: { value } })
  fireEvent.click(screen.getByRole('button', { name: 'Publish job' }))
  expect(await screen.findByText('Job published.')).toBeTruthy()
  fireEvent.click(await screen.findByRole('link', { name: /Edit job/ }))
  fireEvent.change(await screen.findByLabelText('Job title'), {
    target: { value: 'Senior designer' },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
  expect(await screen.findByText('Job posting updated.')).toBeTruthy()
  fireEvent.click(await screen.findByRole('button', { name: /Close job/ }))
  expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Keep published' }))
  fireEvent.click(screen.getByRole('button', { name: 'Keep published' }))
  expect(document.activeElement).toBe(screen.getByRole('button', { name: /Close job/ }))
  expect(writes).toEqual([fields, { title: 'Senior designer' }])
  fireEvent.click(screen.getByRole('button', { name: /Close job/ }))
  fireEvent.click(screen.getByRole('button', { name: 'Confirm closure' }))
  expect(await screen.findByText('Closed')).toBeTruthy()
  expect(writes).toEqual([fields, { title: 'Senior designer' }, { status: 'Closed' }])
})

it('requires login for a direct employer URL and denies a candidate before fetching postings', async () => {
  const fetch = vi.fn<typeof globalThis.fetch>(async () => account('Candidate'))
  vi.stubGlobal('fetch', fetch)
  open('/employer/jobs/new')
  expect(await screen.findByRole('heading', { name: 'Log in' })).toBeTruthy()
  expect(fetch).not.toHaveBeenCalled()
  cleanup()
  signIn()
  open('/employer/jobs/new')
  expect(await screen.findByText('Employer access required')).toBeTruthy()
  expect(fetch).toHaveBeenCalledTimes(1)
})

it('prevents editing another employer’s published posting', async () => {
  signIn()
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValueOnce(account())
      .mockResolvedValueOnce(Response.json({ ...job, employer_id: 'someone-else' })),
  )
  open(`/employer/jobs/${job.id}/edit`)
  expect(await screen.findByRole('alert')).toHaveProperty(
    'textContent',
    'This posting belongs to another employer.',
  )
  expect(screen.queryByRole('button', { name: 'Save changes' })).toBeNull()
})

it('offers a retry when listings cannot be loaded', async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(page([job]))
  vi.stubGlobal('fetch', fetch)
  open('/jobs')
  fireEvent.click(await screen.findByRole('button', { name: 'Try again' }))
  await waitFor(() => expect(screen.getByText(job.title)).toBeTruthy())
})

it('validates trimmed editor fields and preserves edits when a save fails', async () => {
  signIn()
  const fetch = vi.fn<typeof globalThis.fetch>(async (path, init) => {
    if (path === '/api/auth/me') return account()
    if (init?.method === 'PATCH') return Response.json({}, { status: 503 })
    return Response.json(job)
  })
  vi.stubGlobal('fetch', fetch)
  open(`/employer/jobs/${job.id}/edit`)
  const title = await screen.findByLabelText<HTMLInputElement>('Job title')
  fireEvent.change(title, { target: { value: '  a  ' } })
  fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
  expect(title.validity.customError).toBe(true)
  expect(fetch).toHaveBeenCalledTimes(2)
  fireEvent.input(title, { target: { value: 'New position' } })
  fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
  expect(await screen.findByRole('alert')).toHaveProperty(
    'textContent',
    'Job services are unavailable. Try again.',
  )
  expect(title.value).toBe('New position')
})

it('explains an empty filtered search and offers a way back to all openings', async () => {
  vi.stubGlobal('fetch', vi.fn()
    .mockResolvedValueOnce(page([]))
    .mockResolvedValueOnce(page([job])))
  open('/jobs?location=absent')
  expect(await screen.findByText(/No jobs match these filters/)).toBeTruthy()
  fireEvent.click(screen.getByRole('link', { name: 'Clear filters' }))
  expect(await screen.findByRole('link', { name: job.title })).toBeTruthy()
  expect(screen.getByLabelText('Location')).toHaveProperty('value', '')
})

it('recovers from an out-of-range results page while retaining the search', async () => {
  const fetcher = vi.fn()
    .mockResolvedValueOnce(page([], 11, 9))
    .mockResolvedValueOnce(page([job], 11, 2))
  vi.stubGlobal('fetch', fetcher)
  open('/jobs?q=Studio&page=9')
  expect(await screen.findByText('Page 9 is outside these results.')).toBeTruthy()
  fireEvent.click(screen.getByRole('link', { name: 'Previous page' }))
  expect(await screen.findByText('Page 2 of 2')).toBeTruthy()
  expect(fetcher.mock.lastCall?.[0]).toBe('/api/jobs?q=Studio&page=2')
})
