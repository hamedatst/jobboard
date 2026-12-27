// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { App } from '../App';
import { type Job } from './api';

const job: Job = {
  id: 8, employer_id: 7, company_name: 'Signal Studio', title: 'Product designer',
  description: 'Work with our team to improve public service design.', location: 'Ferrara',
  employment_type: 'Full-time', work_mode: 'Hybrid', status: 'Published',
  created_at: '2026-01-15T12:00:00Z', updated_at: '2026-01-15T12:00:00Z',
};

function page(items: Job[], number = 1, total = items.length) {
  return Response.json({ items, page: number, page_size: 10, total });
}
function open(path: string) {
  render(<MemoryRouter initialEntries={[path]}><App /></MemoryRouter>);
}
function saveSession() {
  sessionStorage.setItem('jobboard.session', JSON.stringify({ token: 'test-token', expiresAt: Date.now() + 3600000 }));
}
function account(role: string) { return Response.json({ id: 7, email: 'alex@example.test', role }); }

afterEach(() => {
  cleanup();
  sessionStorage.clear();
  vi.unstubAllGlobals();
});

it.each(['guest', 'returning candidate', 'new candidate'])(
  'restores all four filters and page two after viewing a job as a %s', async viewer => {
    const second = { ...job, id: 9, title: 'Design engineer' };
    const fetchMock = vi.fn(async (path: string) => {
      if (path === '/api/jobs/9') return Response.json(second);
      if (path === '/api/auth/register') return Response.json({ id: 7 }, { status: 201 });
      if (path === '/api/auth/login') return Response.json({ access_token: 'test-token', expires_in: 3600 });
      if (path === '/api/auth/me') return account('Candidate');
      const query = new URL(path, 'http://localhost').searchParams;
      if (!query.has('q')) return page([job], 1, 13);
      return query.get('page') === '2' ? page([second], 2, 11) : page([job], 1, 11);
    });
    vi.stubGlobal('fetch', fetchMock);
    open('/jobs');
    await screen.findByText('13 postings');
    fireEvent.change(screen.getByLabelText('Job title or company'), { target: { value: 'Design' } });
    fireEvent.change(screen.getByLabelText('Location'), { target: { value: 'Ferr' } });
    fireEvent.change(screen.getByLabelText('Work mode'), { target: { value: 'Hybrid' } });
    fireEvent.change(screen.getByLabelText('Employment type'), { target: { value: 'Full-time' } });
    fireEvent.click(screen.getByRole('button', { name: 'Search jobs' }));
    await screen.findByRole('link', { name: job.title });
    expect(document.activeElement).toBe(screen.getByRole('region', { name: 'Job search results' }));
    fireEvent.click(screen.getByRole('link', { name: 'Next' }));
    fireEvent.click(await screen.findByRole('link', { name: second.title }));
    await screen.findByText(job.description);
    if (viewer !== 'guest') {
      fireEvent.click(screen.getByRole('link', { name: 'Log in to apply' }));
      if (viewer === 'new candidate') {
        fireEvent.click(screen.getByRole('link', { name: 'Create an account' }));
        fireEvent.click(screen.getByRole('radio', { name: /Candidate/ }));
        fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'alex@example.test' } });
        fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'test password' } });
        fireEvent.click(screen.getByRole('button', { name: 'Create an account' }));
        await screen.findByText('Account created. Log in to continue.');
      } else {
        fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'alex@example.test' } });
      }
      fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'test password' } });
      fireEvent.click(screen.getByRole('button', { name: 'Log in' }));
      await screen.findByLabelText('Cover letter');
      expect(screen.getByRole('heading', { name: second.title })).toBeTruthy();
    }
    fireEvent.click(screen.getByRole('link', { name: 'Back to jobs' }));
    await screen.findByText('Page 2 of 2');
    expect(screen.getByRole('link', { name: second.title })).toBeTruthy();
    expect(screen.getByText('11 postings')).toBeTruthy();
    expect(screen.getByLabelText<HTMLInputElement>('Job title or company').value).toBe('Design');
    expect(screen.getByLabelText<HTMLInputElement>('Location').value).toBe('Ferr');
    expect(screen.getByLabelText<HTMLSelectElement>('Work mode').value).toBe('Hybrid');
    expect(screen.getByLabelText<HTMLSelectElement>('Employment type').value).toBe('Full-time');
    const query = new URL(fetchMock.mock.calls.at(-1)![0], 'http://localhost').searchParams;
    expect(Object.fromEntries(query)).toEqual({ q: 'Design', location: 'Ferr', work_mode: 'Hybrid', employment_type: 'Full-time', page: '2' });
    fireEvent.click(screen.getByRole('link', { name: 'Clear filters' }));
    await screen.findByText('13 postings');
  },
);

it('validates, publishes, edits and closes an owned job through the dashboard', async () => {
  saveSession();
  let stored: Job | null = null;
  const mutations: object[] = [];
  vi.stubGlobal('fetch', vi.fn(async (path: string, init: RequestInit) => {
    if (path === '/api/auth/me') return account('Employer');
    expect(new Headers(init.headers).get('Authorization')).toBe('Bearer test-token');
    if (path.startsWith('/api/employer/jobs?')) return page(stored ? [stored] : []);
    if (path === '/api/employer/jobs/8') return Response.json(stored);
    const data = JSON.parse(String(init.body));
    mutations.push(data);
    stored = { ...(stored ?? job), ...data };
    return Response.json(stored, { status: init.method === 'POST' ? 201 : 200 });
  }));
  open('/employer/jobs');
  await screen.findByText('Your published and closed postings will appear here.');
  fireEvent.click(screen.getByRole('link', { name: 'Create a job' }));
  const change = (name: string | RegExp, value: string) =>
    fireEvent.change(screen.getByLabelText(name), { target: { value } });
  change('Job title', ' x ');
  change('Company name', job.company_name);
  change('Location', job.location);
  change(/^Job description/, job.description);
  change('Work mode', job.work_mode);
  change('Employment type', job.employment_type);
  fireEvent.click(screen.getByRole('button', { name: 'Publish job' }));
  expect((await screen.findByRole('alert')).textContent).toContain('Job title');
  const titleField = screen.getByLabelText('Job title');
  expect(document.activeElement).toBe(titleField);
  expect(titleField.getAttribute('aria-invalid')).toBe('true');
  expect(titleField.getAttribute('aria-describedby')).toBe(screen.getByRole('alert').id);
  expect(mutations).toHaveLength(0);
  change('Job title', job.title);
  fireEvent.click(screen.getByRole('button', { name: 'Publish job' }));
  await screen.findByText('Job published.');
  fireEvent.click(await screen.findByRole('link', { name: 'Edit ' + job.title }));
  await screen.findByDisplayValue(job.title);
  change('Company name', 'Updated studio');
  change(/^Posting status/, 'Closed');
  fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  await screen.findByText('Job closed.');
  await screen.findByText('Closed');
  expect(mutations).toEqual([
    { title: job.title, company_name: job.company_name, location: job.location, description: job.description,
      work_mode: job.work_mode, employment_type: job.employment_type },
    { company_name: 'Updated studio', status: 'Closed' },
  ]);
});

it('protects management routes for guests and candidates', async () => {
  const fetchMock = vi.fn().mockResolvedValue(account('Candidate'));
  vi.stubGlobal('fetch', fetchMock);
  open('/employer/jobs/new');
  await screen.findByRole('heading', { name: 'Log in' });
  expect(fetchMock).not.toHaveBeenCalled();
  cleanup();
  saveSession();
  open('/employer/jobs/8/edit');
  await screen.findByRole('heading', { name: 'Employer access required' });
  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(within(screen.getByRole('navigation')).queryByText('My postings')).toBeNull();
});

it('shows a private read failure without rendering the edit form', async () => {
  saveSession();
  vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(account('Employer'))
    .mockResolvedValueOnce(Response.json({}, { status: 403 })));
  open('/employer/jobs/8/edit');
  expect((await screen.findByRole('alert')).textContent).toContain('permission');
  expect(screen.queryByRole('button', { name: 'Save changes' })).toBeNull();
});

it('retries unavailable details and offers a route back when a posting has closed', async () => {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValueOnce(new Error())
    .mockResolvedValueOnce(Response.json({}, { status: 404 })));
  open('/jobs/8');
  await screen.findByRole('alert');
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  await screen.findByText('This posting is unavailable.');
  expect(screen.getByRole('link', { name: 'Back to jobs' }).getAttribute('href')).toBe('/jobs');
});

it('distinguishes an empty board from a search with no matches and offers a way back', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => page([])));
  open('/jobs');
  await screen.findByText('No jobs have been published yet.');
  fireEvent.change(screen.getByLabelText('Location'), { target: { value: 'Ravenna' } });
  fireEvent.click(screen.getByRole('button', { name: 'Search jobs' }));
  await screen.findByText('No published jobs match this search.');
  fireEvent.click(screen.getByRole('link', { name: 'Clear filters' }));
  await screen.findByText('No jobs have been published yet.');
});
