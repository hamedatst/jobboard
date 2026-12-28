import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { expectNoAccessibilityViolations } from '../test/axe';
import { renderRoute } from '../test/renderRoute';

describe('accessibility audit (axe-core)', () => {
  it.each([
    ['home page', '/'],
    ['login page', '/login'],
    ['registration page', '/register'],
    ['not-found page', '/no/such/page'],
    ['job search page', '/jobs'],
    ['job not-found page', '/jobs/999'],
  ])('reports no violations on the %s', async (_name, path) => {
    renderRoute(path);
    await screen.findByRole('heading', { level: 1 });

    await expectNoAccessibilityViolations();
  });
});

describe('application shell', () => {
  it('renders the home page inside the header, main and footer landmarks', () => {
    renderRoute('/');

    expect(screen.getByRole('banner')).toBeInTheDocument();
    expect(screen.getByRole('main')).toContainElement(
      screen.getByRole('heading', { level: 1, name: /find your next role/i }),
    );
    expect(screen.getByRole('contentinfo')).toHaveTextContent('JobBoard');
    expect(document.title).toBe('JobBoard');
  });

  it('offers a skip link as the first focusable element, targeting the main content', async () => {
    const { user } = renderRoute('/');

    await user.tab();

    const skipLink = screen.getByRole('link', { name: 'Skip to main content' });
    expect(skipLink).toHaveFocus();
    expect(skipLink).toHaveAttribute('href', `#${screen.getByRole('main').id}`);
  });

  it('offers the job search to guests in the main navigation', () => {
    renderRoute('/');

    const mainNav = screen.getByRole('navigation', { name: 'Main' });
    expect(
      within(mainNav)
        .getAllByRole('link')
        .map((link) => link.textContent),
    ).toEqual(['Find jobs']);
    expect(within(mainNav).getByRole('link', { name: 'Find jobs' })).toHaveAttribute(
      'href',
      '/jobs',
    );
  });

  it('links the brand in the header to the home page', () => {
    renderRoute('/');

    expect(screen.getByRole('link', { name: 'JobBoard' })).toHaveAttribute('href', '/');
  });
});

describe('unknown routes', () => {
  it('shows a not-found page with a descriptive title', () => {
    renderRoute('/no/such/page');

    expect(screen.getByRole('heading', { level: 1, name: 'Page not found' })).toBeInTheDocument();
    expect(document.title).toBe('Page not found · JobBoard');
  });

  it('navigates home from the not-found page and moves focus to the main content', async () => {
    const { router, user } = renderRoute('/no/such/page');

    await user.click(screen.getByRole('link', { name: 'Go to the home page' }));

    expect(router.state.location.pathname).toBe('/');
    expect(
      screen.getByRole('heading', { level: 1, name: /find your next role/i }),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByRole('main')).toHaveFocus();
    });
  });
});
