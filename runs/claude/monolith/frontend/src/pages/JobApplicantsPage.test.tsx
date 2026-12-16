import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { expectNoAccessibilityViolations } from '../test/accessibility';
import {
  applicantPayload,
  applicationResponse,
  COVER_LETTER,
  listResponse,
} from '../test/applications';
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

const APPLICANTS_PATH = '/api/jobs/1/applications?page=1&page_size=10';
const SECOND = applicantPayload({
  id: 6,
  candidate_email: 'second@example.com',
  cover_letter: 'A second cover letter that is long enough.',
  resume_url: 'https://example.com/second-cv.pdf',
});

function applicantItem(email: string): HTMLElement {
  const item = screen.getByRole('heading', { level: 3, name: email }).closest('li');
  if (item === null) {
    throw new Error(`No list entry for ${email}.`);
  }
  return item;
}

function openApplicants(outcomes: Record<string, (Response | Error)[]>) {
  storeSession();
  const fetchMock = mockFetchByPath({
    '/api/auth/me': [userResponse(EMPLOYER)],
    '/api/jobs/1': [jobResponse()],
    ...outcomes,
  });
  renderRoute('/employer/jobs/1/applications');
  return fetchMock;
}

describe('job applicants page', () => {
  it('lists each applicant’s email, cover letter, and résumé link', async () => {
    const fetchMock = openApplicants({
      [APPLICANTS_PATH]: [listResponse([SECOND, applicantPayload()])],
    });

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Applicants for “Backend Engineer”' }),
    ).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'Applications (2)' })).toBeInTheDocument();
    const first = applicantItem('candidate@example.com');
    expect(first).toHaveTextContent(COVER_LETTER);
    expect(first).toHaveTextContent('No résumé link provided.');
    expect(first).toHaveTextContent('Application status: Submitted');
    const second = applicantItem('second@example.com');
    expect(
      within(second).getByRole('link', { name: 'View résumé (opens in a new tab)' }),
    ).toHaveAttribute('href', 'https://example.com/second-cv.pdf');
    expect(within(second).getByRole('link', { name: 'second@example.com' })).toHaveAttribute(
      'href',
      'mailto:second@example.com',
    );
    for (const index of [1, 2]) {
      expect(recordedRequest(fetchMock, index).headers.get('Authorization')).toBe(
        `Bearer ${STORED_TOKEN}`,
      );
    }
    expect(document.title).toBe('Applicants for Backend Engineer · JobBoard');
    await expectNoAccessibilityViolations();
  });

  it('marks an application as reviewed', async () => {
    const fetchMock = openApplicants({
      [APPLICANTS_PATH]: [listResponse([applicantPayload()])],
      '/api/applications/5/status': [applicationResponse({ status: 'Reviewed' })],
    });
    const user = userEvent.setup();

    await user.click(
      await screen.findByRole('button', {
        name: 'Mark as reviewed: application from candidate@example.com',
      }),
    );

    expect(
      await screen.findByText('The application from candidate@example.com is marked as reviewed.'),
    ).toBeInTheDocument();
    const item = applicantItem('candidate@example.com');
    expect(item).toHaveTextContent('Application status: Reviewed');
    expect(within(item).getByRole('button', { name: /^Reject:/ })).toBeEnabled();
    expect(within(item).getByRole('button', { name: /^Move back to submitted:/ })).toBeEnabled();
    expect(
      within(item).queryByRole('button', { name: /^Mark as reviewed:/ }),
    ).not.toBeInTheDocument();
    expect(recordedRequest(fetchMock, 3)).toMatchObject({
      method: 'PATCH',
      url: '/api/applications/5/status',
      json: { status: 'Reviewed' },
    });
  });

  it('explains a failed status change and keeps the status', async () => {
    openApplicants({
      [APPLICANTS_PATH]: [listResponse([applicantPayload()])],
      '/api/applications/5/status': [errorResponse(403)],
    });
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: /^Reject:/ }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'You cannot change this application',
    );
    expect(applicantItem('candidate@example.com')).toHaveTextContent(
      'Application status: Submitted',
    );
  });

  it('keeps the applications of a closed job available', async () => {
    openApplicants({
      '/api/jobs/1': [jobResponse({ status: 'Closed' })],
      [APPLICANTS_PATH]: [listResponse([applicantPayload()])],
    });

    expect(await screen.findByText('This job is closed')).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'Applications (1)' })).toBeInTheDocument();
  });

  it('never renders a résumé address that is not http or https as a link', async () => {
    openApplicants({
      [APPLICANTS_PATH]: [listResponse([applicantPayload({ resume_url: 'javascript:alert(1)' })])],
    });

    const item = await screen.findByRole('heading', { level: 3, name: 'candidate@example.com' });
    const entry = item.closest('li');
    expect(entry).toHaveTextContent('No résumé link provided.');
    expect(entry?.querySelector('a[href^="javascript"]')).toBeNull();
  });

  it('explains when nobody has applied yet', async () => {
    openApplicants({ [APPLICANTS_PATH]: [listResponse([])] });

    expect(await screen.findByRole('heading', { name: 'No applications yet' })).toBeInTheDocument();
  });

  it('refuses jobs of other employers without loading applicants', async () => {
    const fetchMock = openApplicants({ '/api/jobs/1': [jobResponse({ employer_id: 99 })] });

    expect(
      await screen.findByRole('heading', {
        name: 'You can only view applicants for your own jobs',
      }),
    ).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('reports a missing job', async () => {
    openApplicants({ '/api/jobs/1': [errorResponse(404)] });

    expect(
      await screen.findByRole('heading', { name: 'We could not find this job' }),
    ).toBeInTheDocument();
  });

  it('is not available to candidates', async () => {
    storeSession();
    mockFetchByPath({ '/api/auth/me': [userResponse(CANDIDATE)] });

    renderRoute('/employer/jobs/1/applications');

    expect(
      await screen.findByRole('heading', { name: 'This page is for employers' }),
    ).toBeInTheDocument();
  });

  it('is linked from each job in the employer dashboard', async () => {
    storeSession();
    mockFetchByPath({
      '/api/auth/me': [userResponse(EMPLOYER)],
      '/api/employer/jobs?page=1&page_size=10': [jobPageResponse([jobPayload({ id: 3 })])],
    });

    renderRoute('/employer/jobs');

    expect(
      await screen.findByRole('link', { name: 'Applicants for Backend Engineer' }),
    ).toHaveAttribute('href', '/employer/jobs/3/applications');
  });
});
