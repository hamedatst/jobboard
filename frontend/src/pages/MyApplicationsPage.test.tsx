import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { SESSION_STORAGE_KEY } from '../features/auth/sessionStorage';
import { expectNoAccessibilityViolations } from '../test/accessibility';
import { candidateApplicationPayload, COVER_LETTER, listResponse } from '../test/applications';
import {
  CANDIDATE,
  EMPLOYER,
  STORED_TOKEN,
  errorResponse,
  storeSession,
  userResponse,
} from '../test/auth';
import { mockFetchByPath, recordedRequest } from '../test/http';
import { renderRoute } from '../test/renderRoute';

const LIST_PATH = '/api/me/applications?page=1&page_size=10';

function applicationItem(title: string): HTMLElement {
  const item = screen.getByRole('heading', { level: 3, name: title }).closest('li');
  if (item === null) {
    throw new Error(`No list entry for ${title}.`);
  }
  return item;
}

describe('candidate applications dashboard', () => {
  it('shows the job title, submission date, and status of each application', async () => {
    storeSession();
    const fetchMock = mockFetchByPath({
      '/api/auth/me': [userResponse(CANDIDATE)],
      [LIST_PATH]: [
        listResponse([
          candidateApplicationPayload({
            id: 6,
            job_id: 2,
            job_title: 'Data Analyst',
            status: 'Reviewed',
          }),
          candidateApplicationPayload({
            id: 5,
            job_title: 'Backend Engineer',
            job_status: 'Closed',
            status: 'Rejected',
            resume_url: 'https://example.com/cv.pdf',
          }),
        ]),
      ],
    });

    renderRoute('/applications');

    expect(
      await screen.findByRole('heading', { name: 'Your applications (2)' }),
    ).toBeInTheDocument();
    const reviewed = applicationItem('Data Analyst');
    expect(within(reviewed).getByRole('link', { name: 'Data Analyst' })).toHaveAttribute(
      'href',
      '/jobs/2',
    );
    expect(reviewed).toHaveTextContent('Application status: Reviewed');
    expect(reviewed).toHaveTextContent('Applied on');
    expect(within(reviewed).getByText('Applied on').querySelector('time')).toHaveAttribute(
      'datetime',
      '2026-12-10T10:00:00Z',
    );
    const closed = applicationItem('Backend Engineer');
    expect(
      within(closed).queryByRole('link', { name: 'Backend Engineer' }),
    ).not.toBeInTheDocument();
    expect(closed).toHaveTextContent('This job is now closed');
    expect(closed).toHaveTextContent('Application status: Rejected');
    expect(recordedRequest(fetchMock, 1).headers.get('Authorization')).toBe(
      `Bearer ${STORED_TOKEN}`,
    );
    expect(
      within(screen.getByRole('navigation', { name: 'Main' })).getByRole('link', {
        name: 'My applications',
      }),
    ).toHaveAttribute('aria-current', 'page');
    expect(document.title).toBe('My applications · JobBoard');
    await expectNoAccessibilityViolations();
  });

  it('shows the submitted cover letter and résumé link on request', async () => {
    storeSession();
    mockFetchByPath({
      '/api/auth/me': [userResponse(CANDIDATE)],
      [LIST_PATH]: [
        listResponse([candidateApplicationPayload({ resume_url: 'https://example.com/cv.pdf' })]),
      ],
    });
    const user = userEvent.setup();
    renderRoute('/applications');

    await user.click(await screen.findByText('Your application'));

    expect(screen.getByText(COVER_LETTER)).toBeVisible();
    const link = screen.getByRole('link', { name: 'Your résumé (opens in a new tab)' });
    expect(link).toHaveAttribute('href', 'https://example.com/cv.pdf');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('invites candidates without applications to browse jobs', async () => {
    storeSession();
    mockFetchByPath({ '/api/auth/me': [userResponse(CANDIDATE)], [LIST_PATH]: [listResponse([])] });

    renderRoute('/applications');

    expect(
      await screen.findByRole('heading', { name: 'You have not applied for any jobs yet' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Browse jobs' })).toHaveAttribute('href', '/jobs');
  });

  it('paginates the applications', async () => {
    storeSession();
    const many = Array.from({ length: 10 }, (_, index) =>
      candidateApplicationPayload({ id: index + 1, job_title: `Job ${String(index)}` }),
    );
    mockFetchByPath({
      '/api/auth/me': [userResponse(CANDIDATE)],
      [LIST_PATH]: [listResponse(many, { total: 12 })],
    });

    renderRoute('/applications');

    const pagination = await screen.findByRole('navigation', { name: 'Your applications pages' });
    expect(within(pagination).getByRole('link', { name: 'Next page' })).toHaveAttribute(
      'href',
      '/applications?page=2',
    );
  });

  it('offers a retry when loading fails', async () => {
    storeSession();
    mockFetchByPath({
      '/api/auth/me': [userResponse(CANDIDATE)],
      [LIST_PATH]: [errorResponse(500), listResponse([])],
    });
    const user = userEvent.setup();
    renderRoute('/applications');

    await user.click(await screen.findByRole('button', { name: 'Try again' }));

    expect(
      await screen.findByRole('heading', { name: 'You have not applied for any jobs yet' }),
    ).toBeInTheDocument();
  });

  it('ends the session when the API rejects the token', async () => {
    storeSession();
    mockFetchByPath({
      '/api/auth/me': [userResponse(CANDIDATE)],
      [LIST_PATH]: [errorResponse(401)],
    });

    renderRoute('/applications');

    expect(await screen.findByText('Your login has expired')).toBeInTheDocument();
    expect(localStorage.getItem(SESSION_STORAGE_KEY)).toBeNull();
  });

  it('is not available to employers', async () => {
    storeSession();
    const fetchMock = mockFetchByPath({ '/api/auth/me': [userResponse(EMPLOYER)] });

    renderRoute('/applications');

    expect(
      await screen.findByRole('heading', { name: 'This page is for candidates' }),
    ).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('link', { name: 'My applications' })).not.toBeInTheDocument();
  });
});
