import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { describe, expect, it } from 'vitest';

import { CANDIDATE, healthy, storeSession, unauthorized } from './authFixtures';
import {
  DEGRADED_PLATFORM,
  HEALTHY_PLATFORM,
  jsonResponse,
  mockApi,
  mockFetch,
} from './fetchMocks';
import { renderRoute } from './renderRoute';

/**
 * Automated WCAG checks with axe-core in jsdom. Colour contrast cannot be computed without a
 * rendering engine, so it is verified separately against the design tokens (tokens.test.ts).
 */
async function axeViolations() {
  const results = await axe.run(document.documentElement, {
    rules: { 'color-contrast': { enabled: false } },
  });
  return results.violations.map(({ id, help, nodes }) => ({ id, help, count: nodes.length }));
}

describe('accessibility (axe-core)', () => {
  it('home page with all services operational has no detectable violations', async () => {
    mockFetch(jsonResponse(200, HEALTHY_PLATFORM));
    renderRoute('/');
    await screen.findByText('All services are operational');

    expect(await axeViolations()).toEqual([]);
  });

  it('home page in a degraded state has no detectable violations', async () => {
    mockFetch(jsonResponse(503, DEGRADED_PLATFORM));
    renderRoute('/');
    await screen.findByText('Some services are unavailable');

    expect(await axeViolations()).toEqual([]);
  });

  it('not-found page has no detectable violations', async () => {
    mockFetch(jsonResponse(200, HEALTHY_PLATFORM));
    renderRoute('/missing');
    await screen.findByRole('heading', { name: 'Page not found' });

    expect(await axeViolations()).toEqual([]);
  });

  it('sign-in page has no detectable violations', async () => {
    mockApi({});
    renderRoute('/login');
    await screen.findByRole('heading', { name: 'Sign in' });

    expect(await axeViolations()).toEqual([]);
  });

  it('registration page showing validation errors has no detectable violations', async () => {
    mockApi({});
    const user = userEvent.setup();
    renderRoute('/register');
    await user.click(screen.getByRole('button', { name: 'Create account' }));
    await screen.findByText('Choose an account type.');

    expect(await axeViolations()).toEqual([]);
  });

  it('account page and signed-in header have no detectable violations', async () => {
    storeSession(CANDIDATE);
    mockApi({ 'GET /api/auth/me': () => jsonResponse(200, CANDIDATE) });
    renderRoute('/account');
    await screen.findByText('Signed in until');

    expect(await axeViolations()).toEqual([]);
  });

  it('session-ended notice has no detectable violations', async () => {
    storeSession(CANDIDATE);
    mockApi({ 'GET /api/auth/me': unauthorized, 'GET /api/health': healthy });
    renderRoute('/');
    await screen.findByText('Your session has ended');

    expect(await axeViolations()).toEqual([]);
  });
});
