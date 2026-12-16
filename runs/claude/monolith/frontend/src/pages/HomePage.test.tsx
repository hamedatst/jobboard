import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { expectNoAccessibilityViolations } from '../test/accessibility';
import { CANDIDATE, EMPLOYER, storeSession, userResponse } from '../test/auth';
import { jsonResponse, mockFetchByPath } from '../test/http';
import { jobPageResponse, jobPayload } from '../test/jobs';
import { renderRoute } from '../test/renderRoute';

const healthy = () => jsonResponse(200, { status: 'ok', database: 'ok' });

async function openHomePage() {
  const view = renderRoute('/');
  await screen.findByText(/All services are operational/);
  return view;
}

function card(name: string) {
  return screen.getByRole('region', { name });
}

describe('home page', () => {
  it('introduces JobBoard with a job search, next steps, and the service status', async () => {
    mockFetchByPath({ '/api/health': [healthy()] });

    await openHomePage();

    expect(
      screen.getAllByRole('heading', { level: 1 }).map((heading) => heading.textContent),
    ).toEqual(['Find your next job or your next hire']);
    expect(screen.getByRole('search', { name: 'Quick job search' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'browse all published jobs' })).toHaveAttribute(
      'href',
      '/jobs',
    );
    expect(
      within(card('For candidates')).getByRole('link', { name: 'Create a candidate account' }),
    ).toHaveAttribute('href', '/register');
    expect(
      within(card('For employers')).getByRole('link', { name: 'Create an employer account' }),
    ).toHaveAttribute('href', '/register');
    expect(card('Service status')).toBeInTheDocument();
    await expectNoAccessibilityViolations();
  });

  it('opens the job listings with the entered search', async () => {
    const fetchMock = mockFetchByPath({
      '/api/health': [healthy()],
      '/api/jobs?q=engineer&location=ferrara&page=1&page_size=10': [
        jobPageResponse([jobPayload()]),
      ],
    });
    const user = userEvent.setup();
    const { router } = await openHomePage();
    const search = screen.getByRole('search', { name: 'Quick job search' });

    await user.type(
      within(search).getByRole('searchbox', { name: 'Job title or company' }),
      ' engineer ',
    );
    await user.type(within(search).getByRole('searchbox', { name: 'Location' }), 'ferrara');
    await user.click(within(search).getByRole('button', { name: 'Search jobs' }));

    expect(await screen.findByText('Showing 1–1 of 1 job')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/jobs');
    expect(router.state.location.search).toBe('?q=engineer&location=ferrara');
    expect(screen.getByRole('searchbox', { name: 'Job title or company' })).toHaveValue('engineer');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('opens all jobs when the search is submitted empty', async () => {
    mockFetchByPath({
      '/api/health': [healthy()],
      '/api/jobs?page=1&page_size=10': [jobPageResponse([jobPayload()])],
    });
    const user = userEvent.setup();
    const { router } = await openHomePage();

    await user.click(screen.getByRole('button', { name: 'Search jobs' }));

    expect(await screen.findByText('Showing 1–1 of 1 job')).toBeInTheDocument();
    expect(router.state.location.search).toBe('');
  });

  it.each([
    ['Create a candidate account', 'Candidate'],
    ['Create an employer account', 'Employer'],
  ])('preselects the account type from “%s”', async (linkName, accountType) => {
    mockFetchByPath({ '/api/health': [healthy()] });
    const user = userEvent.setup();
    await openHomePage();

    await user.click(screen.getByRole('link', { name: linkName }));

    await screen.findByRole('heading', { level: 1, name: 'Create your account' });
    expect(screen.getByRole('radio', { name: accountType })).toBeChecked();
  });

  it('shows candidates their next steps', async () => {
    storeSession();
    mockFetchByPath({ '/api/health': [healthy()], '/api/auth/me': [userResponse(CANDIDATE)] });

    renderRoute('/');

    const applications = await screen.findByRole('region', { name: 'Follow your applications' });
    expect(within(applications).getByRole('link', { name: 'My applications' })).toHaveAttribute(
      'href',
      '/applications',
    );
    expect(screen.queryByRole('link', { name: /Create an? .* account/ })).not.toBeInTheDocument();
    await screen.findByText(/All services are operational/);
    await expectNoAccessibilityViolations();
  });

  it('shows employers their next steps', async () => {
    storeSession();
    mockFetchByPath({ '/api/health': [healthy()], '/api/auth/me': [userResponse(EMPLOYER)] });

    renderRoute('/');

    const publish = await screen.findByRole('region', { name: 'Publish a job' });
    expect(within(publish).getByRole('link', { name: 'Post a job' })).toHaveAttribute(
      'href',
      '/employer/jobs/new',
    );
    expect(within(card('Manage your jobs')).getByRole('link', { name: 'My jobs' })).toHaveAttribute(
      'href',
      '/employer/jobs',
    );
    await screen.findByText(/All services are operational/);
  });
});
