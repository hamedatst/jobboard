import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { HEALTHY_PLATFORM, jsonResponse, mockFetch } from '../test/fetchMocks';
import { renderRoute } from '../test/renderRoute';

describe('application routes', () => {
  it('renders the home page inside the shared layout landmarks', async () => {
    mockFetch(jsonResponse(200, HEALTHY_PLATFORM));
    renderRoute('/');

    expect(screen.getByRole('banner')).toBeInTheDocument();
    expect(screen.getByRole('main')).toBeInTheDocument();
    expect(screen.getByRole('contentinfo')).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 1, name: 'Connecting employers and job seekers' }),
    ).toBeInTheDocument();
    await screen.findByText('All services are operational');
    await waitFor(() => {
      expect(document.title).toBe('JobBoard — Recruitment platform');
    });
  });

  it('offers a skip link as the first keyboard stop', async () => {
    mockFetch(jsonResponse(200, HEALTHY_PLATFORM));
    const user = userEvent.setup();
    renderRoute('/');

    await user.tab();

    const skipLink = screen.getByRole('link', { name: 'Skip to main content' });
    expect(skipLink).toHaveFocus();
    expect(skipLink).toHaveAttribute('href', '#main-content');
    expect(screen.getByRole('main')).toHaveAttribute('id', 'main-content');
    await screen.findByText('All services are operational');
  });

  it('shows a not-found page for unknown paths with a way back home', async () => {
    mockFetch(jsonResponse(200, HEALTHY_PLATFORM));
    const user = userEvent.setup();
    const { router } = renderRoute('/no-such-page');

    expect(screen.getByRole('heading', { level: 1, name: 'Page not found' })).toBeInTheDocument();
    await waitFor(() => {
      expect(document.title).toBe('Page not found · JobBoard');
    });

    await user.click(screen.getByRole('link', { name: 'Go to the home page' }));

    expect(router.state.location.pathname).toBe('/');
    expect(await screen.findByText('All services are operational')).toBeInTheDocument();
  });
});
