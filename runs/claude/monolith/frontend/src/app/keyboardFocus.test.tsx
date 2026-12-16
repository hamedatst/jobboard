import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import {
  applicantPayload,
  applicationResponse,
  candidateApplicationPayload,
  listResponse,
} from '../test/applications';
import { CANDIDATE, EMPLOYER, errorResponse, storeSession, userResponse } from '../test/auth';
import { mockFetchByPath } from '../test/http';
import { jobPageResponse, jobPayload, jobResponse } from '../test/jobs';
import { renderRoute } from '../test/renderRoute';

/*
 * Keyboard focus after actions that replace the control that was used (UI-07): focus moves to
 * the heading of the new content instead of falling back to the start of the document, and
 * busy buttons stay focusable (`aria-disabled`) instead of being disabled.
 */

const APPLICANTS_PATH = '/api/jobs/1/applications?page=1&page_size=10';
const MY_APPLICATIONS = (page: number) => `/api/me/applications?page=${String(page)}&page_size=10`;

describe('keyboard focus after actions', () => {
  it('keeps focus on the busy status button, then on the application', async () => {
    storeSession();
    mockFetchByPath({
      '/api/auth/me': [userResponse(EMPLOYER)],
      '/api/jobs/1': [jobResponse()],
      [APPLICANTS_PATH]: [listResponse([applicantPayload()])],
      '/api/applications/5/status': [applicationResponse({ status: 'Reviewed' })],
    });
    const user = userEvent.setup();
    renderRoute('/employer/jobs/1/applications');

    await user.click(
      await screen.findByRole('button', {
        name: 'Mark as reviewed: application from candidate@example.com',
      }),
    );

    expect(
      await screen.findByText('The application from candidate@example.com is marked as reviewed.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 3, name: 'candidate@example.com' })).toHaveFocus();
  });

  it('marks status buttons as unavailable without removing them from the focus order', async () => {
    storeSession();
    mockFetchByPath({
      '/api/auth/me': [userResponse(EMPLOYER)],
      '/api/jobs/1': [jobResponse()],
      [APPLICANTS_PATH]: [listResponse([applicantPayload()])],
      '/api/applications/5/status': ['pending'],
    });
    const user = userEvent.setup();
    renderRoute('/employer/jobs/1/applications');

    await user.click(
      await screen.findByRole('button', {
        name: 'Mark as reviewed: application from candidate@example.com',
      }),
    );

    const busy = screen.getByRole('button', {
      name: 'Marking as reviewed…: application from candidate@example.com',
    });
    expect(busy).toHaveFocus();
    expect(busy).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByRole('button', { name: /^Reject:/ })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
  });

  it('keeps focus on the job’s button while it is being closed', async () => {
    storeSession();
    mockFetchByPath({
      '/api/auth/me': [userResponse(EMPLOYER)],
      '/api/employer/jobs?page=1&page_size=10': [
        jobPageResponse([jobPayload({ id: 2, title: 'Data Analyst' })]),
      ],
      '/api/jobs/2': ['pending'],
    });
    const user = userEvent.setup();
    renderRoute('/employer/jobs');

    await user.click(await screen.findByRole('button', { name: 'Close job Data Analyst' }));

    const busy = screen.getByRole('button', { name: 'Closing… Data Analyst' });
    expect(busy).toHaveFocus();
    expect(busy).toHaveAttribute('aria-disabled', 'true');
  });

  it('moves focus to the results after a new search', async () => {
    mockFetchByPath({
      '/api/jobs?page=1&page_size=10': [jobPageResponse([jobPayload()])],
      '/api/jobs?q=acme&page=1&page_size=10': [jobPageResponse([jobPayload()])],
    });
    const user = userEvent.setup();
    renderRoute('/jobs');
    await screen.findByText('Showing 1–1 of 1 job');

    await user.type(screen.getByRole('searchbox', { name: 'Job title or company' }), 'acme');
    await user.keyboard('{Enter}');

    expect(await screen.findByText('Showing 1–1 of 1 job')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Search results' })).toHaveFocus();
  });

  it('moves focus to the list after opening the next page of a dashboard', async () => {
    storeSession();
    const firstPage = Array.from({ length: 10 }, (_, index) =>
      candidateApplicationPayload({ id: index + 1, job_title: `Job ${String(index + 1)}` }),
    );
    mockFetchByPath({
      '/api/auth/me': [userResponse(CANDIDATE)],
      [MY_APPLICATIONS(1)]: [listResponse(firstPage, { total: 11 })],
      [MY_APPLICATIONS(2)]: [
        listResponse([candidateApplicationPayload({ id: 11, job_title: 'Job 11' })], {
          page: 2,
          total: 11,
        }),
      ],
    });
    const user = userEvent.setup();
    renderRoute('/applications');

    const pages = await screen.findByRole('navigation', { name: 'Your applications pages' });
    await user.click(within(pages).getByRole('link', { name: 'Next page' }));

    expect(await screen.findByRole('heading', { level: 3, name: 'Job 11' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Your applications (11)' })).toHaveFocus();
  });

  it('moves focus to the reloaded list after “Try again”', async () => {
    storeSession();
    mockFetchByPath({
      '/api/auth/me': [userResponse(CANDIDATE)],
      [MY_APPLICATIONS(1)]: [errorResponse(500), listResponse([candidateApplicationPayload()])],
    });
    const user = userEvent.setup();
    renderRoute('/applications');

    await user.click(await screen.findByRole('button', { name: 'Try again' }));

    expect(
      await screen.findByRole('heading', { level: 2, name: 'Your applications (1)' }),
    ).toHaveFocus();
  });

  it('keeps focus in the main content after retrying a page that failed to load', async () => {
    mockFetchByPath({ '/api/jobs/1': [errorResponse(500), 'pending'] });
    const user = userEvent.setup();
    renderRoute('/jobs/1');

    await user.click(await screen.findByRole('button', { name: 'Try again' }));

    expect(screen.getByRole('main')).toHaveFocus();
    expect(screen.getByRole('status')).toHaveTextContent('Loading job…');
  });
});
