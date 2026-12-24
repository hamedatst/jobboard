import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { AppLayout } from '../components/layout/AppLayout';
import { expectNoAccessibilityViolations } from '../test/axe';
import { renderRoute } from '../test/renderRoute';
import { RouteErrorPage } from './RouteErrorPage';

function FailingPage(): never {
  throw new Error('database connection string leaked');
}

function renderFailingRoute() {
  // React and React Router log the caught render error; keep test output clean.
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);

  return renderRoute('/', {
    routes: [
      {
        element: <AppLayout />,
        children: [
          {
            errorElement: <RouteErrorPage />,
            children: [{ index: true, element: <FailingPage /> }],
          },
        ],
      },
    ],
  });
}

describe('RouteErrorPage', () => {
  it('replaces a failing page with a friendly message and keeps the site header', () => {
    renderFailingRoute();

    expect(
      screen.getByRole('heading', { level: 1, name: 'Something went wrong' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('banner')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to the home page' })).toHaveAttribute('href', '/');
    expect(screen.queryByText(/database connection string/i)).not.toBeInTheDocument();
    expect(document.title).toBe('Something went wrong · JobBoard');
  });

  it('reports no accessibility violations', async () => {
    renderFailingRoute();

    await expectNoAccessibilityViolations();
  });
});
