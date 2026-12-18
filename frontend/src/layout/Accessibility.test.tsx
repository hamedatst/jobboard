// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import axe from 'axe-core'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import { App } from '../App'
import type { Role } from '../accounts/api'

const job = {
  id: 'one',
  employer_id: 'owner',
  title: 'Systems designer',
  company_name: 'Studio',
  description: 'Build accessible applications for public services.',
  location: 'Ferrara',
  work_mode: 'Hybrid',
  employment_type: 'Full-time',
  status: 'Published',
  created_at: '2026-01-03T11:00:00Z',
  updated_at: '2026-01-03T11:00:00Z',
}
const submission = {
  id: 'submission',
  job_id: job.id,
  candidate_id: 'candidate',
  cover_letter: job.description,
  resume_url: 'https://example.test/work',
  status: 'Submitted',
  created_at: job.created_at,
  updated_at: job.created_at,
  job_title: job.title,
  candidate_email: 'candidate@example.test',
}

function open(path: string, role?: Role) {
  if (role) {
    const payload = btoa(JSON.stringify({ exp: Date.now() / 1000 + 1800 }))
    sessionStorage.setItem('jobboard.accessToken', `head.${payload}.signed`)
  }
  const fetcher = vi.fn<typeof fetch>(async (input) => {
    const url = new URL(String(input), 'http://example.test')
    if (url.pathname === '/api/health') return Response.json({ status: 'ok' })
    if (url.pathname === '/api/auth/me') {
      return Response.json({
        id: role === 'Employer' ? 'owner' : 'candidate',
        email: 'user@example.test',
        role,
      })
    }
    if (url.pathname === '/api/jobs/one') return Response.json(job)
    const page = { total: 1, page: 1, page_size: 10 }
    if (url.pathname === '/api/jobs' || url.pathname === '/api/employer/jobs') {
      return Response.json({ ...page, items: [job] })
    }
    if (url.pathname === '/api/me/applications' || url.pathname === '/api/jobs/one/applications') {
      return Response.json({ ...page, items: [submission], job_title: job.title })
    }
    throw new Error(`Unexpected request to ${url.pathname}`)
  })
  vi.stubGlobal('fetch', fetcher)
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  )
  return fetcher
}
afterEach(() => {
  cleanup()
  sessionStorage.clear()
  vi.unstubAllGlobals()
})

const routes: [string, Role | undefined, string][] = [
  ['/', undefined, 'Connected'],
  ['/status', undefined, 'Connected'],
  ['/jobs', undefined, job.title],
  ['/jobs/one', undefined, 'Log in to apply'],
  ['/login', undefined, 'Email address'],
  ['/register', undefined, 'Account type'],
  ['/account', 'Employer', 'user@example.test'],
  ['/jobs/one', 'Candidate', 'Cover letter'],
  ['/me/applications', 'Candidate', job.title],
  ['/employer/jobs', 'Employer', 'Published'],
  ['/employer/jobs/new', 'Employer', 'Job title'],
  ['/employer/jobs/one/edit', 'Employer', 'Job title'],
  ['/employer/jobs/one/applications', 'Employer', submission.candidate_email],
]

it.each(routes)(
  'provides named, structured controls on %s for %s',
  async (route, role, readyText) => {
    open(route, role)
    await screen.findByText(readyText)
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(screen.getByRole('link', { name: 'Skip to content' }).getAttribute('href')).toBe(
      '#' + screen.getByRole('main').id,
    )
    const audit = await axe.run(document.body, {
      runOnly: {
        type: 'rule',
        values: [
          'aria-allowed-attr',
          'aria-valid-attr-value',
          'aria-valid-attr',
          'button-name',
          'duplicate-id-aria',
          'heading-order',
          'image-alt',
          'label',
          'landmark-one-main',
          'landmark-unique',
          'link-name',
          'page-has-heading-one',
          'select-name',
          'region',
        ],
      },
    })
    expect(audit.passes.length).toBeGreaterThan(0)
    expect(
      audit.violations.map(({ id, nodes }) => ({ id, targets: nodes.map((node) => node.target) })),
    ).toEqual([])
  },
)

it('searches from the landing page and moves focus to the results landmark', async () => {
  const fetcher = open('/')
  await screen.findByText('Connected')
  fireEvent.change(screen.getByLabelText('Job title or company'), { target: { value: 'R&D' } })
  fireEvent.change(screen.getByLabelText('Location'), { target: { value: 'Ferrara' } })
  fireEvent.click(screen.getByRole('button', { name: 'Search jobs' }))
  await screen.findByText(job.title)
  expect(fetcher.mock.lastCall?.[0]).toBe('/api/jobs?q=R%26D&location=Ferrara')
  expect(document.activeElement).toBe(screen.getByRole('main'))
  expect(document.title).toBe('Find a job · JobBoard')
})

it('lets the user check and conceal the entered password', () => {
  open('/login')
  const field = screen.getByLabelText<HTMLInputElement>('Password')
  fireEvent.change(field, { target: { value: 'my-password' } })
  fireEvent.click(screen.getByRole('button', { name: 'Show password' }))
  expect(field.type).toBe('text')
  fireEvent.click(screen.getByRole('button', { name: 'Hide password' }))
  expect(field.type).toBe('password')
  expect(field.value).toBe('my-password')
})
