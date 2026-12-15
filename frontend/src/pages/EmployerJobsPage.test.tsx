import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { SESSION_STORAGE_KEY } from '../features/auth/sessionStorage';
import { expectNoAccessibilityViolations } from '../test/accessibility';
import {
  CANDIDATE,
  EMPLOYER,
  STORED_TOKEN,
  errorResponse,
  storeSession,
  userResponse,
} from '../test/auth';
import { mockFetchByPath, recordedRequest } from '../test/http';
import { jobPageResponse, jobPayload, jobResponse } from '../test/jobs';
import { renderRoute } from '../test/renderRoute';

const LIST_PATH = '/api/employer/jobs?page=1&page_size=10';
const OPEN_JOB = jobPayload({ id: 2, title: 'Data Analyst' });
const CLOSED_JOB = jobPayload({ id: 1, title: 'Backend Engineer', status: 'Closed' });

/** The list entry of the job with the given title. */
function jobItem(title: string): HTMLElement {
  const item = screen.getByRole('heading', { level: 3, name: title }).closest('li');
  if (item === null) {
    throw new Error(`No list entry for ${title}.`);
  }
  return item;
}

describe('employer job management', () => {
  it('lists the employer’s published and closed jobs', async () => {
    storeSession();
    const fetchMock = mockFetchByPath({
      '/api/auth/me': [userResponse(EMPLOYER)],
      [LIST_PATH]: [jobPageResponse([OPEN_JOB, CLOSED_JOB])],
    });

    renderRoute('/employer/jobs');

    expect(await screen.findByRole('heading', { name: 'Your jobs (2)' })).toBeInTheDocument();
    const open = jobItem('Data Analyst');
    const closed = jobItem('Backend Engineer');
    expect(open).toHaveTextContent('Data Analyst');
    expect(open).toHaveTextContent('Published');
    expect(within(open).getByRole('link', { name: 'Edit Data Analyst' })).toHaveAttribute(
      'href',
      '/employer/jobs/2/edit',
    );
    expect(within(open).getByRole('button', { name: 'Close job Data Analyst' })).toBeEnabled();
    expect(closed).toHaveTextContent('Closed');
    expect(
      within(closed).getByRole('button', { name: 'Reopen job Backend Engineer' }),
    ).toBeEnabled();
    expect(recordedRequest(fetchMock, 1).headers.get('Authorization')).toBe(
      `Bearer ${STORED_TOKEN}`,
    );
    expect(screen.getByRole('link', { name: 'Post a job' })).toHaveAttribute(
      'href',
      '/employer/jobs/new',
    );
    expect(
      within(screen.getByRole('navigation', { name: 'Main' })).getByRole('link', {
        name: 'My jobs',
      }),
    ).toHaveAttribute('aria-current', 'page');
    expect(document.title).toBe('My jobs · JobBoard');
    await expectNoAccessibilityViolations();
  });

  it('closes a job and confirms that it left public search', async () => {
    storeSession();
    const fetchMock = mockFetchByPath({
      '/api/auth/me': [userResponse(EMPLOYER)],
      [LIST_PATH]: [jobPageResponse([OPEN_JOB])],
      '/api/jobs/2': [jobResponse({ ...OPEN_JOB, status: 'Closed' })],
    });
    const user = userEvent.setup();
    renderRoute('/employer/jobs');

    await user.click(await screen.findByRole('button', { name: 'Close job Data Analyst' }));

    expect(
      await screen.findByText('“Data Analyst” is closed. It no longer appears in public search.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reopen job Data Analyst' })).toHaveFocus();
    expect(recordedRequest(fetchMock, 2)).toMatchObject({
      method: 'PATCH',
      url: '/api/jobs/2',
      json: { status: 'Closed' },
    });
  });

  it('explains a failed status change', async () => {
    storeSession();
    mockFetchByPath({
      '/api/auth/me': [userResponse(EMPLOYER)],
      [LIST_PATH]: [jobPageResponse([OPEN_JOB])],
      '/api/jobs/2': [errorResponse(403)],
    });
    const user = userEvent.setup();
    renderRoute('/employer/jobs');

    await user.click(await screen.findByRole('button', { name: 'Close job Data Analyst' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('You cannot change this job');
    expect(screen.getByRole('button', { name: 'Close job Data Analyst' })).toBeEnabled();
  });

  it('confirms a newly published job', async () => {
    storeSession();
    mockFetchByPath({
      '/api/auth/me': [userResponse(EMPLOYER)],
      [LIST_PATH]: [jobPageResponse([OPEN_JOB])],
    });

    renderRoute({
      pathname: '/employer/jobs',
      state: { notice: { kind: 'created', jobTitle: 'Data Analyst' } },
    });

    expect(await screen.findByText('Job published')).toBeInTheDocument();
    expect(
      screen.getByText('“Data Analyst” is now visible in public job search.'),
    ).toBeInTheDocument();
  });

  it('invites employers without jobs to post one', async () => {
    storeSession();
    mockFetchByPath({
      '/api/auth/me': [userResponse(EMPLOYER)],
      [LIST_PATH]: [jobPageResponse([])],
    });

    renderRoute('/employer/jobs');

    expect(
      await screen.findByRole('heading', { name: 'You have not posted any jobs yet' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Post your first job' })).toBeInTheDocument();
  });

  it('paginates the employer’s jobs', async () => {
    storeSession();
    const many = Array.from({ length: 10 }, (_, index) => jobPayload({ id: index + 1 }));
    mockFetchByPath({
      '/api/auth/me': [userResponse(EMPLOYER)],
      [LIST_PATH]: [jobPageResponse(many, { total: 11 })],
    });

    renderRoute('/employer/jobs');

    const pagination = await screen.findByRole('navigation', { name: 'Your jobs pages' });
    expect(within(pagination).getByRole('link', { name: 'Next page' })).toHaveAttribute(
      'href',
      '/employer/jobs?page=2',
    );
  });

  it('ends the session when the API rejects the token', async () => {
    storeSession();
    mockFetchByPath({
      '/api/auth/me': [userResponse(EMPLOYER)],
      [LIST_PATH]: [errorResponse(401)],
    });

    renderRoute('/employer/jobs');

    expect(await screen.findByRole('heading', { level: 1, name: 'Log in' })).toBeInTheDocument();
    expect(await screen.findByText('Your login has expired')).toBeInTheDocument();
    expect(localStorage.getItem(SESSION_STORAGE_KEY)).toBeNull();
  });

  it('is not available to candidates', async () => {
    storeSession();
    const fetchMock = mockFetchByPath({ '/api/auth/me': [userResponse(CANDIDATE)] });

    renderRoute('/employer/jobs');

    expect(
      await screen.findByRole('heading', { name: 'This page is for employers' }),
    ).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('link', { name: 'My jobs' })).not.toBeInTheDocument();
  });

  it('asks visitors to log in first', async () => {
    renderRoute('/employer/jobs');

    expect(await screen.findByRole('heading', { level: 1, name: 'Log in' })).toBeInTheDocument();
  });
});
