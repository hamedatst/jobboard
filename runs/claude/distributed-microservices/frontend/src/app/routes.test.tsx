import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { CANDIDATE, EMPLOYER, healthy, storeSession, unauthorized } from '../test/authFixtures';
import { jsonResponse, mockApi } from '../test/fetchMocks';
import { apiJob, pageOf } from '../test/jobFixtures';
import { renderRoute } from '../test/renderRoute';

const jobs = pageOf([apiJob()]);

describe('application routes', () => {
  it('renders the job search home page inside the shared layout landmarks', async () => {
    mockApi({ 'GET /api/jobs': jobs });
    renderRoute('/');

    expect(screen.getByRole('banner')).toBeInTheDocument();
    expect(screen.getByRole('main')).toBeInTheDocument();
    expect(screen.getByRole('contentinfo')).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 1, name: 'Find your next job' }),
    ).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'Backend Engineer' })).toBeInTheDocument();
    await waitFor(() => {
      expect(document.title).toBe('JobBoard — Recruitment platform');
    });
  });

  it('offers a skip link as the first keyboard stop', async () => {
    mockApi({ 'GET /api/jobs': jobs });
    const user = userEvent.setup();
    renderRoute('/');

    await user.tab();

    const skipLink = screen.getByRole('link', { name: 'Skip to main content' });
    expect(skipLink).toHaveFocus();
    expect(skipLink).toHaveAttribute('href', '#main-content');
    expect(screen.getByRole('main')).toHaveAttribute('id', 'main-content');
    await screen.findByRole('link', { name: 'Backend Engineer' });
  });

  it('shows a not-found page for unknown paths with a way back home', async () => {
    mockApi({ 'GET /api/jobs': jobs });
    const user = userEvent.setup();
    const { router } = renderRoute('/no-such-page');

    expect(screen.getByRole('heading', { level: 1, name: 'Page not found' })).toBeInTheDocument();
    await waitFor(() => {
      expect(document.title).toBe('Page not found · JobBoard');
    });

    await user.click(screen.getByRole('link', { name: 'Go to the home page' }));

    expect(router.state.location.pathname).toBe('/');
    expect(await screen.findByRole('link', { name: 'Backend Engineer' })).toBeInTheDocument();
  });

  it('offers sign-in and registration to guests in the header', async () => {
    mockApi({ 'GET /api/jobs': jobs });
    const user = userEvent.setup();
    const { router } = renderRoute('/');
    const nav = screen.getByRole('navigation', { name: 'Account' });

    await user.click(within(nav).getByRole('link', { name: 'Create account' }));
    expect(router.state.location.pathname).toBe('/register');

    await user.click(within(nav).getByRole('link', { name: 'Sign in' }));
    expect(router.state.location.pathname).toBe('/login');
  });

  it('tells users on public pages that their session ended', async () => {
    storeSession(CANDIDATE);
    mockApi({ 'GET /api/auth/me': unauthorized, 'GET /api/jobs': jobs });
    const user = userEvent.setup();
    renderRoute('/');

    expect(await screen.findByText('Your session has ended')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Sign in again' })).toHaveAttribute('href', '/login');

    await user.click(screen.getByRole('button', { name: 'Dismiss' }));

    expect(screen.queryByText('Your session has ended')).not.toBeInTheDocument();
    await screen.findByRole('link', { name: 'Backend Engineer' });
  });

  it('links to the platform status page from the footer', async () => {
    mockApi({ 'GET /api/jobs': jobs, 'GET /api/health': healthy });
    const user = userEvent.setup();
    const { router } = renderRoute('/');

    await user.click(
      within(screen.getByRole('contentinfo')).getByRole('link', { name: 'Platform status' }),
    );

    expect(router.state.location.pathname).toBe('/status');
    expect(screen.getByRole('heading', { level: 1, name: 'System status' })).toBeInTheDocument();
    expect(await screen.findByText('All services are operational')).toBeInTheDocument();
  });

  it('shows the job management link in the main navigation to employers only', async () => {
    storeSession(EMPLOYER);
    mockApi({
      'GET /api/auth/me': () => jsonResponse(200, EMPLOYER),
      'GET /api/jobs': jobs,
      'GET /api/employer/jobs': pageOf([apiJob()]),
    });
    const user = userEvent.setup();
    const { router } = renderRoute('/');
    const nav = screen.getByRole('navigation', { name: 'Main' });

    expect(within(nav).getByRole('link', { name: 'Find jobs' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await user.click(within(nav).getByRole('link', { name: 'My jobs' }));

    expect(router.state.location.pathname).toBe('/employer/jobs');
    expect(within(nav).getByRole('link', { name: 'My jobs' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(await screen.findByRole('link', { name: 'Backend Engineer' })).toBeInTheDocument();
  });

  it('shows candidates their applications dashboard instead of job management', async () => {
    storeSession(CANDIDATE);
    mockApi({
      'GET /api/auth/me': () => jsonResponse(200, CANDIDATE),
      'GET /api/jobs': jobs,
      'GET /api/me/applications': () =>
        jsonResponse(200, { items: [], page: 1, page_size: 10, total: 0 }),
    });
    const user = userEvent.setup();
    const { router } = renderRoute('/');
    const nav = screen.getByRole('navigation', { name: 'Main' });

    expect(
      within(nav)
        .getAllByRole('link')
        .map((link) => link.textContent),
    ).toEqual(['Find jobs', 'My applications']);
    await screen.findByRole('link', { name: 'Backend Engineer' });
    await user.click(within(nav).getByRole('link', { name: 'My applications' }));

    expect(router.state.location.pathname).toBe('/applications');
    expect(within(nav).getByRole('link', { name: 'My applications' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(
      await screen.findByRole('heading', { name: 'You haven’t applied for any jobs yet' }),
    ).toBeInTheDocument();
  });

  it('shows guests only the public navigation', async () => {
    mockApi({ 'GET /api/jobs': jobs });
    renderRoute('/');
    const nav = screen.getByRole('navigation', { name: 'Main' });

    expect(
      within(nav)
        .getAllByRole('link')
        .map((link) => link.textContent),
    ).toEqual(['Find jobs']);
    await screen.findByRole('link', { name: 'Backend Engineer' });
  });

  it.each([
    ['/applications', 'Candidate', EMPLOYER],
    ['/employer/jobs/7/applications', 'Employer', CANDIDATE],
  ] as const)('shows %s only to %s accounts', async (path, allowed, account) => {
    storeSession(account);
    const fetchMock = mockApi({ 'GET /api/auth/me': () => jsonResponse(200, account) });
    renderRoute(path);

    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'This page isn’t available to your account',
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(new RegExp(`only available to ${allowed.toLowerCase()} accounts`)),
    ).toBeVisible();
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(1); // only the session check, no data requests
    });
  });

  it.each(['/applications', '/employer/jobs/7/applications'])(
    'sends guests from %s to the sign-in page',
    async (path) => {
      mockApi({});
      const { router } = renderRoute(path);

      await waitFor(() => {
        expect(router.state.location.pathname).toBe('/login');
      });
      expect(router.state.location.state).toEqual({ from: path });
    },
  );
});
