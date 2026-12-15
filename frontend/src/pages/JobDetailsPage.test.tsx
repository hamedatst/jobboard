import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { expectNoAccessibilityViolations } from '../test/accessibility';
import {
  CANDIDATE,
  EMPLOYER,
  STORED_TOKEN,
  errorResponse,
  storeSession,
  userResponse,
} from '../test/auth';
import { mockFetch, mockFetchByPath, recordedRequest } from '../test/http';
import { jobPageResponse, jobPayload, jobResponse } from '../test/jobs';
import { renderRoute } from '../test/renderRoute';

describe('job details page', () => {
  it('shows the complete job description and facts', async () => {
    mockFetch(jobResponse({ id: 4 }));

    renderRoute('/jobs/4');

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Backend Engineer' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Company:/).parentElement).toHaveTextContent('Acme Corp');
    expect(screen.getByText(/You will work with Python and PostgreSQL\./)).toBeInTheDocument();
    expect(screen.getByRole('list')).toHaveTextContent('Ferrara, Italy');
    expect(screen.getByRole('list')).toHaveTextContent('Hybrid');
    expect(screen.getByRole('list')).toHaveTextContent('Full-time');
    expect(screen.getByRole('region', { name: 'About the role' })).toBeInTheDocument();
    expect(screen.queryByText('This job is closed')).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Edit job' })).not.toBeInTheDocument();
    expect(document.title).toBe('Backend Engineer · JobBoard');
    await expectNoAccessibilityViolations();
  });

  it('shows a closed job to its owner, requested with the access token', async () => {
    storeSession();
    const fetchMock = mockFetchByPath({
      '/api/auth/me': [userResponse(EMPLOYER)],
      '/api/jobs/1': [jobResponse({ status: 'Closed' })],
    });

    renderRoute('/jobs/1');

    expect(await screen.findByText('This job is closed')).toBeInTheDocument();
    expect(screen.getByText('Closed')).toBeInTheDocument();
    const notice = screen.getByText(/its page is visible only to you/);
    expect(within(notice).getByRole('link', { name: 'My jobs' })).toHaveAttribute(
      'href',
      '/employer/jobs',
    );
    // The job is requested only after the stored login was confirmed, with its token.
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(recordedRequest(fetchMock, 0).url).toBe('/api/auth/me');
    const jobRequest = recordedRequest(fetchMock, 1);
    expect(jobRequest.url).toBe('/api/jobs/1');
    expect(jobRequest.headers.get('Authorization')).toBe(`Bearer ${STORED_TOKEN}`);
    await expectNoAccessibilityViolations();
  });

  it('treats a closed job as not found for the public', async () => {
    const fetchMock = mockFetch(errorResponse(404));

    renderRoute('/jobs/1');

    expect(
      await screen.findByRole('heading', { name: 'We could not find this job' }),
    ).toBeInTheDocument();
    expect(recordedRequest(fetchMock, 0).headers.has('Authorization')).toBe(false);
  });

  it('offers editing only to the employer who owns the job', async () => {
    storeSession();
    mockFetchByPath({ '/api/auth/me': [userResponse(EMPLOYER)], '/api/jobs/1': [jobResponse()] });

    renderRoute('/jobs/1');

    expect(await screen.findByRole('link', { name: 'Edit job' })).toHaveAttribute(
      'href',
      '/employer/jobs/1/edit',
    );
  });

  it('does not offer editing to other users', async () => {
    storeSession();
    mockFetchByPath({ '/api/auth/me': [userResponse(CANDIDATE)], '/api/jobs/1': [jobResponse()] });

    renderRoute('/jobs/1');

    await screen.findByRole('heading', { level: 1, name: 'Backend Engineer' });
    expect(screen.queryByRole('link', { name: 'Edit job' })).not.toBeInTheDocument();
  });

  it('returns to the search the job was opened from', async () => {
    mockFetchByPath({
      '/api/jobs?q=acme&page=1&page_size=10': [jobPageResponse([jobPayload({ id: 1 })])],
      '/api/jobs/1': [jobResponse()],
    });
    const user = userEvent.setup();
    const { router } = renderRoute('/jobs?q=acme');

    await user.click(await screen.findByRole('link', { name: 'Backend Engineer' }));
    await user.click(await screen.findByRole('link', { name: 'Back to jobs' }));

    expect(router.state.location.pathname).toBe('/jobs');
    expect(router.state.location.search).toBe('?q=acme');
  });

  it('explains when the job does not exist', async () => {
    mockFetch(errorResponse(404));

    renderRoute('/jobs/99');

    expect(
      await screen.findByRole('heading', { name: 'We could not find this job' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Browse jobs' })).toHaveAttribute('href', '/jobs');
  });

  it('does not request invalid job ids', () => {
    const fetchMock = mockFetch();

    renderRoute('/jobs/not-a-number');

    expect(screen.getByRole('heading', { name: 'We could not find this job' })).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('offers a retry when loading fails', async () => {
    mockFetch(errorResponse(500), jobResponse());
    const user = userEvent.setup();
    renderRoute('/jobs/1');

    await user.click(await screen.findByRole('button', { name: 'Try again' }));

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Backend Engineer' }),
    ).toBeInTheDocument();
  });
});
