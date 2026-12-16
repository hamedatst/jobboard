import { screen, within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { expectNoAccessibilityViolations } from '../test/accessibility';
import { applicationResponse, COVER_LETTER } from '../test/applications';
import {
  CANDIDATE,
  EMPLOYER,
  STORED_TOKEN,
  errorResponse,
  storeSession,
  userResponse,
} from '../test/auth';
import { jsonResponse, mockFetch, mockFetchByPath, recordedRequest } from '../test/http';
import { jobResponse } from '../test/jobs';
import { renderRoute } from '../test/renderRoute';

const APPLY_PATH = '/api/jobs/1/applications';

function applySection() {
  return screen.getByRole('region', { name: 'Apply for this job' });
}

async function openJobAsCandidate(outcomes: Record<string, (Response | Error)[]>) {
  storeSession();
  const fetchMock = mockFetchByPath({
    '/api/auth/me': [userResponse(CANDIDATE)],
    '/api/jobs/1': [jobResponse()],
    ...outcomes,
  });
  const view = renderRoute('/jobs/1');
  await screen.findByRole('heading', { level: 1, name: 'Backend Engineer' });
  return { ...view, fetchMock };
}

async function submit(user: UserEvent, coverLetter = COVER_LETTER, resumeUrl = '') {
  await user.type(screen.getByRole('textbox', { name: 'Cover letter' }), coverLetter);
  if (resumeUrl) {
    await user.type(screen.getByRole('textbox', { name: 'Résumé link (optional)' }), resumeUrl);
  }
  await user.click(screen.getByRole('button', { name: 'Submit application' }));
}

describe('applying for a job', () => {
  it('submits an application and confirms it', async () => {
    const { fetchMock } = await openJobAsCandidate({
      [APPLY_PATH]: [applicationResponse({}, 201)],
    });
    const user = userEvent.setup();
    await expectNoAccessibilityViolations();

    await submit(user, `  ${COVER_LETTER} `, ' https://example.com/cv.pdf ');

    expect(await screen.findByText('Application submitted')).toBeInTheDocument();
    expect(screen.getByText('Application submitted').closest('[tabindex="-1"]')).toHaveFocus();
    expect(
      within(applySection()).getByRole('link', { name: 'View my applications' }),
    ).toHaveAttribute('href', '/applications');
    expect(screen.queryByRole('button', { name: 'Submit application' })).not.toBeInTheDocument();
    const request = recordedRequest(fetchMock, 2);
    expect(request).toMatchObject({ method: 'POST', url: APPLY_PATH });
    expect(request.headers.get('Authorization')).toBe(`Bearer ${STORED_TOKEN}`);
    expect(request.json).toEqual({
      cover_letter: COVER_LETTER,
      resume_url: 'https://example.com/cv.pdf',
    });
  });

  it('validates the form before sending', async () => {
    const { fetchMock } = await openJobAsCandidate({});
    const user = userEvent.setup();

    await submit(user, 'Too short', 'example.com/cv');

    const coverLetter = screen.getByRole('textbox', { name: 'Cover letter' });
    expect(coverLetter).toHaveFocus();
    expect(coverLetter).toHaveAccessibleDescription(
      /Your cover letter must be at least 20 characters\./,
    );
    expect(
      screen.getByRole('textbox', { name: 'Résumé link (optional)' }),
    ).toHaveAccessibleDescription(/Enter a full web address starting with https:\/\//);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await expectNoAccessibilityViolations();
  });

  it('explains a duplicate application', async () => {
    await openJobAsCandidate({
      [APPLY_PATH]: [errorResponse(409, 'You have already applied for this job.')],
      '/api/jobs/1': [jobResponse(), jobResponse()],
    });
    const user = userEvent.setup();

    await submit(user);

    expect(await screen.findByText('You have already applied for this job')).toBeInTheDocument();
  });

  it('explains that the job closed in the meantime', async () => {
    await openJobAsCandidate({
      [APPLY_PATH]: [errorResponse(409)],
      '/api/jobs/1': [jobResponse(), errorResponse(404)],
    });
    const user = userEvent.setup();

    await submit(user);

    expect(await screen.findByText('This job no longer accepts applications')).toBeInTheDocument();
  });

  it('shows fields the API rejected', async () => {
    await openJobAsCandidate({
      [APPLY_PATH]: [
        jsonResponse(422, {
          detail: [{ loc: ['body', 'resume_url'], msg: 'Invalid', type: 'value_error' }],
        }),
      ],
    });
    const user = userEvent.setup();

    await submit(user, COVER_LETTER, 'https://example.com/cv');

    expect(await screen.findByRole('alert')).toHaveTextContent('Some details are not valid');
    expect(screen.getByRole('textbox', { name: 'Résumé link (optional)' })).toHaveFocus();
  });

  it('explains connection problems and keeps the text', async () => {
    await openJobAsCandidate({ [APPLY_PATH]: [new TypeError('Failed to fetch')] });
    const user = userEvent.setup();

    await submit(user);

    expect(await screen.findByRole('alert')).toHaveTextContent('We could not reach JobBoard');
    expect(screen.getByRole('textbox', { name: 'Cover letter' })).toHaveValue(COVER_LETTER);
  });

  it('asks visitors to log in and returns them to the job', async () => {
    mockFetch(jobResponse());
    const user = userEvent.setup();
    const { router } = renderRoute('/jobs/1');

    await user.click(await screen.findByRole('link', { name: 'Log in to apply' }));

    expect(router.state.location.pathname).toBe('/login');
    expect(router.state.location.state).toEqual({ from: '/jobs/1' });
  });

  it('does not offer applying to employers', async () => {
    storeSession();
    mockFetchByPath({
      '/api/auth/me': [userResponse({ ...EMPLOYER, id: 77 })],
      '/api/jobs/1': [jobResponse()],
    });

    renderRoute('/jobs/1');

    await screen.findByRole('heading', { level: 1, name: 'Backend Engineer' });
    expect(screen.queryByRole('region', { name: 'Apply for this job' })).not.toBeInTheDocument();
  });

  it('does not offer applying to closed jobs', async () => {
    storeSession();
    mockFetchByPath({
      '/api/auth/me': [userResponse(EMPLOYER)],
      '/api/jobs/1': [jobResponse({ status: 'Closed' })],
    });

    renderRoute('/jobs/1');

    await screen.findByText('This job is closed');
    expect(screen.queryByRole('region', { name: 'Apply for this job' })).not.toBeInTheDocument();
  });
});
