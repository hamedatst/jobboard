// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { App } from '../App';

const job = { id: 8, employer_id: 7, company_name: 'Signal Studio', title: 'Product designer',
  description: 'Work with our team to improve public service design.', location: 'Ferrara',
  employment_type: 'Full-time', work_mode: 'Hybrid', status: 'Published',
  created_at: '2026-01-15T12:00:00Z', updated_at: '2026-01-15T12:00:00Z' };
const letter = 'I have worked on design projects with small teams.';
const candidateEmail = 'candidate@example.test';
const entry = { id: 11, job_id: job.id, candidate_id: 4, cover_letter: letter, resume_url: null,
  status: 'Submitted', created_at: job.created_at, updated_at: job.updated_at };

function open(path: string, role?: 'Candidate' | 'Employer') {
  if (role) sessionStorage.setItem('jobboard.session', JSON.stringify({ token: 'valid', expiresAt: Date.now() + 600000 }));
  render(<MemoryRouter initialEntries={[path]}><App /></MemoryRouter>);
}
function account(role: string) {
  return Response.json({ id: role === 'Employer' ? 7 : 4, email: role === 'Candidate' ? candidateEmail : 'owner@example.test', role });
}
function page(items: unknown[], extra = {}) {
  return Response.json({ items, page: 1, total: items.length, page_size: 10, ...extra });
}
function change(name: string | RegExp, value: string) {
  fireEvent.change(screen.getByLabelText(name), { target: { value } });
}

afterEach(() => {
  cleanup();
  sessionStorage.clear();
  vi.unstubAllGlobals();
});

it('returns from login to the job, validates the application and shows the submitted record', async () => {
  const submitted: object[] = [];
  vi.stubGlobal('fetch', vi.fn(async (path: string, init: RequestInit) => {
    if (path === '/api/jobs/8') return Response.json(job);
    if (path === '/api/auth/login') return Response.json({ access_token: 'valid', expires_in: 3600 });
    if (path === '/api/auth/me') return account('Candidate');
    expect(new Headers(init.headers).get('Authorization')).toBe('Bearer valid');
    if (path.startsWith('/api/me/applications?')) return page([{ ...entry, job_title: job.title }]);
    expect(path).toBe('/api/jobs/8/applications');
    expect(init.method).toBe('POST');
    submitted.push(JSON.parse(String(init.body)));
    return Response.json(entry, { status: 201 });
  }));
  open('/jobs/8');
  fireEvent.click(await screen.findByRole('link', { name: 'Log in to apply' }));
  change('Email address', candidateEmail);
  change('Password', 'an account password');
  fireEvent.click(screen.getByRole('button', { name: 'Log in' }));
  await screen.findByLabelText('Cover letter');
  change('Cover letter', ' too short ');
  fireEvent.click(screen.getByRole('button', { name: 'Submit application' }));
  expect((await screen.findByRole('alert')).textContent).toContain('20–1,000');
  const field = screen.getByLabelText('Cover letter');
  expect(document.activeElement).toBe(field);
  expect(field.getAttribute('aria-invalid')).toBe('true');
  expect(field.getAttribute('aria-describedby')).toBe(screen.getByRole('alert').id);
  change('Cover letter', letter);
  expect(field.hasAttribute('aria-invalid')).toBe(false);
  change(/Résumé URL/, 'ftp://example.test/cv');
  fireEvent.click(screen.getByRole('button', { name: 'Submit application' }));
  expect(screen.getByRole('alert').textContent).toContain('HTTP or HTTPS');
  expect(submitted).toHaveLength(0);
  change(/Résumé URL/, '');
  fireEvent.click(screen.getByRole('button', { name: 'Submit application' }));
  await screen.findByText('Application submitted.');
  await screen.findByRole('heading', { name: job.title });
  expect(screen.getByText('Submitted', { selector: '.job-status' })).toBeTruthy();
  const displayedDate = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(new Date(entry.created_at));
  expect(screen.getByText(displayedDate).getAttribute('datetime')).toBe(entry.created_at);
  expect(submitted).toEqual([{ cover_letter: letter, resume_url: null }]);
});

it('marks every invalid application field and focuses the first remaining error on submit', async () => {
  const submitApplication = vi.fn().mockResolvedValue(Response.json(entry, { status: 201 }));
  vi.stubGlobal('fetch', vi.fn(async (path: string) => {
    if (path === '/api/auth/me') return account('Candidate');
    if (path === '/api/jobs/8') return Response.json(job);
    if (path.startsWith('/api/me/applications?')) return page([{ ...entry, job_title: job.title }]);
    expect(path).toBe('/api/jobs/8/applications');
    return submitApplication();
  }));
  open('/jobs/8', 'Candidate');
  const cover = await screen.findByLabelText('Cover letter');
  const resume = screen.getByLabelText(/Résumé URL/);
  const submit = screen.getByRole('button', { name: 'Submit application' });
  change('Cover letter', 'short');
  change(/Résumé URL/, 'ftp://example.test/cv');
  fireEvent.click(submit);

  expect(screen.getAllByRole('alert')).toHaveLength(2);
  expect(document.activeElement).toBe(cover);
  expect(cover.getAttribute('aria-invalid')).toBe('true');
  expect(cover.getAttribute('aria-describedby')).toBe(screen.getByText(/20–1,000/, { selector: '[role="alert"]' }).id);
  const urlError = screen.getByText(/HTTP or HTTPS/, { selector: '[role="alert"]' }).id;
  expect(resume.getAttribute('aria-invalid')).toBe('true');
  expect(resume.getAttribute('aria-describedby')).toBe(urlError);

  change(/Résumé URL/, 'still invalid');
  expect(screen.getAllByRole('alert')).toHaveLength(2);
  change('Cover letter', letter);
  expect(cover.hasAttribute('aria-invalid')).toBe(false);
  expect(screen.getByRole('alert').id).toBe(urlError);
  fireEvent.click(submit);
  expect(document.activeElement).toBe(resume);
  expect(submitApplication).not.toHaveBeenCalled();

  change(/Résumé URL/, 'https://example.test/cv');
  expect(screen.queryByRole('alert')).toBeNull();
  fireEvent.click(submit);
  await screen.findByText('Application submitted.');
  expect(submitApplication).toHaveBeenCalledTimes(1);
});

it.each(['You have already applied for this job.', 'This job is closed.'])(
  'shows the submission conflict: %s', async message => {
    vi.stubGlobal('fetch', vi.fn(async (path: string) => {
      if (path === '/api/auth/me') return account('Candidate');
      if (path === '/api/jobs/8') return Response.json(job);
      return Response.json({ detail: message }, { status: 409 });
    }));
    open('/jobs/8', 'Candidate');
    await screen.findByLabelText('Cover letter');
    change('Cover letter', letter);
    fireEvent.click(screen.getByRole('button', { name: 'Submit application' }));
    expect((await screen.findByRole('alert')).textContent).toBe(message);
    expect(screen.getByLabelText<HTMLTextAreaElement>('Cover letter').value).toBe(letter);
  },
);

it('reviews applicants for a closed posting and keeps the saved state after a failed update', async () => {
  const statusChanges: object[] = [];
  const resume = 'https://candidate.example/cv.pdf';
  vi.stubGlobal('fetch', vi.fn(async (path: string, init: RequestInit) => {
    if (path === '/api/auth/me') return account('Employer');
    expect(new Headers(init.headers).get('Authorization')).toBe('Bearer valid');
    if (path.startsWith('/api/employer/jobs?')) return page([{ ...job, status: 'Closed' }]);
    if (path.startsWith('/api/jobs/8/applications?')) return page([
      { ...entry, candidate_email: candidateEmail, resume_url: resume },
    ], { job_title: job.title });
    expect(path).toBe('/api/applications/11/status');
    expect(init.method).toBe('PATCH');
    statusChanges.push(JSON.parse(String(init.body)));
    return statusChanges.length === 1 ? Response.json({}, { status: 503 }) : Response.json({ ...entry, status: 'Reviewed' });
  }));
  open('/employer/jobs', 'Employer');
  fireEvent.click(await screen.findByRole('link', { name: 'View applicants for ' + job.title }));
  const card = within(await screen.findByRole('article', { name: candidateEmail }));
  expect(card.getByText(letter)).toBeTruthy();
  expect(card.getByRole('link', { name: /Open résumé/ }).getAttribute('href')).toBe(resume);
  change('Application status', 'Reviewed');
  fireEvent.click(card.getByRole('button', { name: 'Save status' }));
  await card.findByRole('alert');
  expect(card.getByText('Submitted', { selector: '.job-status' })).toBeTruthy();
  fireEvent.click(card.getByRole('button', { name: 'Save status' }));
  await card.findByText('Status updated to Reviewed.');
  expect(card.getByText('Reviewed', { selector: '.job-status' })).toBeTruthy();
  expect(statusChanges).toEqual([{ status: 'Reviewed' }, { status: 'Reviewed' }]);
});

it('loads the candidate’s current status on revisit and supports another page', async () => {
  vi.stubGlobal('fetch', vi.fn(async (path: string) => {
    if (path === '/api/auth/me') return account('Candidate');
    if (path.endsWith('page=2')) return page([{ ...entry, status: 'Rejected', job_title: 'Other posting' }], { page: 2, total: 11 });
    return page([{ ...entry, status: 'Reviewed', job_title: job.title }], { total: 11 });
  }));
  open('/me/applications', 'Candidate');
  await screen.findByText('Reviewed');
  fireEvent.click(screen.getByRole('link', { name: 'Next' }));
  await screen.findByRole('heading', { name: 'Other posting' });
  expect(screen.getByText('Rejected')).toBeTruthy();
});

it('blocks candidates from the review route and employers from tracking', async () => {
  const fetchMock = vi.fn().mockResolvedValueOnce(account('Candidate')).mockResolvedValueOnce(account('Employer'));
  vi.stubGlobal('fetch', fetchMock);
  open('/employer/jobs/8/applicants', 'Candidate');
  await screen.findByRole('heading', { name: 'Employer access required' });
  cleanup();
  open('/me/applications', 'Employer');
  await screen.findByRole('heading', { name: 'Candidate access required' });
  expect(fetchMock).toHaveBeenCalledTimes(2);
});

it('requires login after a private application request rejects the saved token', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(account('Candidate')).mockResolvedValueOnce(Response.json({}, { status: 401 })));
  open('/me/applications', 'Candidate');
  await screen.findByRole('heading', { name: 'Log in' });
  expect(sessionStorage.length).toBe(0);
});

it('offers a path to public jobs when the candidate has no applications', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(account('Candidate')).mockResolvedValueOnce(page([])));
  open('/me/applications', 'Candidate');
  await screen.findByText('You haven’t submitted any applications yet.');
  expect(within(screen.getByRole('main')).getByRole('link', { name: 'Find jobs' }).getAttribute('href')).toBe('/jobs');
});

it('retries tracking with the same candidate session after temporary service unavailability', async () => {
  const tracking = vi.fn()
    .mockResolvedValueOnce(Response.json({ detail: 'Service temporarily unavailable.' }, { status: 503 }))
    .mockResolvedValueOnce(page([{ ...entry, status: 'Reviewed', job_title: job.title }]));
  vi.stubGlobal('fetch', vi.fn(async (path: string, init: RequestInit) => {
    if (path === '/api/auth/me') return account('Candidate');
    expect(path).toBe('/api/me/applications?');
    expect(new Headers(init.headers).get('Authorization')).toBe('Bearer valid');
    return tracking();
  }));

  open('/me/applications', 'Candidate');
  await screen.findByRole('alert');
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  await screen.findByRole('heading', { name: job.title });
  expect(screen.getByText('Reviewed')).toBeTruthy();
  expect(screen.queryByRole('alert')).toBeNull();
  expect(tracking).toHaveBeenCalledTimes(2);
});

it('restores the application form after retrying a failed account lookup on a job', async () => {
  const profile = vi.fn().mockResolvedValueOnce(Response.json({}, { status: 503 }))
    .mockResolvedValueOnce(account('Candidate'));
  vi.stubGlobal('fetch', vi.fn(async (path: string) => path === '/api/auth/me' ? profile() : Response.json(job)));
  open('/jobs/8', 'Candidate');
  await screen.findByText('Your account could not be loaded.');
  expect(screen.getByRole('heading', { name: job.title })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  await screen.findByLabelText('Cover letter');
  expect(profile).toHaveBeenCalledTimes(2);
});
