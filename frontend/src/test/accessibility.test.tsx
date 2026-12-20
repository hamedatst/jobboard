import { screen } from '@testing-library/react';
import axe from 'axe-core';
import { describe, expect, it } from 'vitest';

import { DEGRADED_PLATFORM, HEALTHY_PLATFORM, jsonResponse, mockFetch } from './fetchMocks';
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
});
