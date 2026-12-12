import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppLayout } from '../components/layout/AppLayout';
import { RouteErrorPage } from '../pages/RouteErrorPage';
import { expectNoAccessibilityViolations } from '../test/accessibility';
import { jsonResponse, mockFetch } from '../test/http';
import { renderRoute } from '../test/renderRoute';

function BrokenPage(): never {
  throw new Error('Simulated rendering failure with internal details');
}

async function waitForStatusCheck(): Promise<void> {
  await screen.findByText(/All services are operational/);
}

describe('application routes', () => {
  beforeEach(() => {
    mockFetch(jsonResponse(200, { status: 'ok', database: 'ok' }));
  });

  it('renders the home page inside the shared layout', async () => {
    renderRoute('/');

    expect(
      screen.getByRole('heading', { level: 1, name: 'Welcome to JobBoard' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('banner')).toContainElement(
      screen.getByRole('link', { name: 'JobBoard' }),
    );
    expect(screen.getByRole('contentinfo')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Skip to main content' })).toHaveAttribute(
      'href',
      '#main-content',
    );
    expect(screen.getByRole('main')).toHaveAttribute('id', 'main-content');
    expect(document.title).toBe('JobBoard');
    await waitForStatusCheck();
  });

  it('shows a helpful not-found page for unknown paths', () => {
    renderRoute('/no-such-page');

    expect(screen.getByRole('heading', { level: 1, name: 'Page not found' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to the home page' })).toHaveAttribute('href', '/');
    expect(document.title).toBe('Page not found · JobBoard');
  });

  it('keeps focus in place on the initial page load', async () => {
    renderRoute('/');

    expect(screen.getByRole('main')).not.toHaveFocus();
    await waitForStatusCheck();
  });

  it('moves focus to the main content after navigating', async () => {
    const user = userEvent.setup();
    renderRoute('/no-such-page');

    await user.click(screen.getByRole('link', { name: 'Go to the home page' }));

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Welcome to JobBoard' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('main')).toHaveFocus();
    await waitForStatusCheck();
  });

  it('shows a friendly error page without technical details when a page crashes', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    renderRoute('/', [
      {
        element: <AppLayout />,
        children: [
          {
            errorElement: <RouteErrorPage />,
            children: [{ index: true, element: <BrokenPage /> }],
          },
        ],
      },
    ]);

    expect(
      screen.getByRole('heading', { level: 1, name: 'Something went wrong' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reload page' })).toBeInTheDocument();
    expect(screen.getByRole('banner')).toBeInTheDocument();
    expect(screen.queryByText(/internal details/)).not.toBeInTheDocument();
  });

  it.each(['/', '/no-such-page'])(
    'has no detectable accessibility violations at %s',
    async (path) => {
      renderRoute(path);
      if (path === '/') {
        await waitForStatusCheck();
      }

      await expectNoAccessibilityViolations();
    },
  );
});
