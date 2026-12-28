// @vitest-environment jsdom
import entrySource from '../index.html?raw';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import axe from 'axe-core';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { App } from './App';
import type { Role } from './accounts/api';

const job = {
  id: 8, employer_id: 7, company_name: 'Signal Studio', title: 'Product designer',
  description: 'Design services with a small local team.', location: 'Ferrara',
  employment_type: 'Full-time', work_mode: 'Hybrid', status: 'Published',
  created_at: '2026-01-15T12:00:00Z', updated_at: '2026-01-15T12:00:00Z',
};
const submission = {
  id: 3, job_id: job.id, candidate_id: 4, job_title: job.title, candidate_email: 'candidate@example.test',
  status: 'Reviewed', cover_letter: 'I design tools for public services.', resume_url: null,
  created_at: job.created_at, updated_at: job.created_at,
};

function open(path: string, role?: Role) {
  const entry = new DOMParser().parseFromString(entrySource, 'text/html');
  document.documentElement.lang = entry.documentElement.lang;
  function page(items: unknown[]) {
    return { items, total: items.length, page: 1, page_size: 10 };
  }
  if (role) sessionStorage.setItem('jobboard.session', JSON.stringify({ token: 'test', expiresAt: Date.now() + 600000 }));
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    switch (url) {
      case '/api/health': return Response.json({ status: 'ok' });
      case '/api/auth/me': return Response.json({ id: 7, role, email: 'alex@example.test' });
      case '/api/jobs?':
      case '/api/employer/jobs?': return Response.json(page([job]));
      case '/api/jobs/8':
      case '/api/employer/jobs/8': return Response.json(job);
      case '/api/me/applications?': return Response.json(page([submission]));
      case '/api/jobs/8/applications?': return Response.json({ ...page([submission]), job_title: job.title });
      default: throw new Error('Unexpected request ' + url);
    }
  }));
  render(<MemoryRouter initialEntries={[path]}><App /></MemoryRouter>);
}

afterEach(() => {
  cleanup();
  sessionStorage.clear();
  vi.unstubAllGlobals();
});

const screens: Array<[string, Role | undefined, string]> = [
  ['/', undefined, 'Connected'],
  ['/register', undefined, 'Account type'],
  ['/login', undefined, 'Password'],
  ['/account', 'Employer', 'alex@example.test'],
  ['/jobs', undefined, '1 posting'],
  ['/jobs/8', undefined, 'Log in to apply'],
  ['/jobs/8', 'Candidate', 'Submit application'],
  ['/me/applications', 'Candidate', 'Reviewed'],
  ['/employer/jobs', 'Employer', 'Published'],
  ['/employer/jobs/new', 'Employer', 'Publish job'],
  ['/employer/jobs/8/edit', 'Employer', 'Save changes'],
  ['/employer/jobs/8/applicants', 'Employer', 'Save status'],
];

async function checkAccessibleMarkup() {
  expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
  expect(document.title).toContain('JobBoard');
  const results = await axe.run(document, {
    runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'] },
    // jsdom has no layout or paint engine. Palette contrast is tested separately.
    rules: { 'color-contrast': { enabled: false } },
  });
  expect(results.passes.some(rule => rule.id === 'html-has-lang')).toBe(true);
  expect(results.violations.map(({ id, nodes }) => ({ id, targets: nodes.map(node => node.target) }))).toEqual([]);
}

it.each(screens)('checks accessible markup on %s for %s', async (path, role, ready) => {
  open(path, role);
  await screen.findByText(ready);
  await checkAccessibleMarkup();
});

it('checks accessible markup with registration errors visible', async () => {
  open('/register');
  fireEvent.click(screen.getByRole('radio', { name: /Candidate/ }));
  fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'invalid-email' } });
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'short' } });
  fireEvent.click(screen.getByRole('button', { name: 'Create an account' }));
  expect(screen.getAllByRole('alert')).toHaveLength(2);
  await checkAccessibleMarkup();
});

it('checks accessible markup with application errors visible', async () => {
  open('/jobs/8', 'Candidate');
  fireEvent.change(await screen.findByLabelText('Cover letter'), { target: { value: 'short' } });
  fireEvent.change(screen.getByLabelText(/Résumé URL/), { target: { value: 'ftp://example.test/cv' } });
  fireEvent.click(screen.getByRole('button', { name: 'Submit application' }));
  expect(screen.getAllByRole('alert')).toHaveLength(2);
  await checkAccessibleMarkup();
});

it('offers a skip target and moves focus to main after a route change', async () => {
  open('/login');
  const main = screen.getByRole('main');
  expect(screen.getByRole('link', { name: 'Skip to content' }).getAttribute('href')).toBe('#' + main.id);
  fireEvent.click(screen.getByRole('link', { name: 'Find jobs' }));
  await screen.findByText('1 posting');
  expect(document.activeElement).toBe(main);
});
