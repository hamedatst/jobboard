import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { expectNoAccessibilityViolations } from '../test/axe';
import { installFakeBackend, storeSessionFor } from '../test/fakeBackend';
import { renderRoute } from '../test/renderRoute';
import type { Role } from '../types/user';

function renderAs(role: Role) {
  const backend = installFakeBackend();
  storeSessionFor(backend, backend.addAccount({ email: 'ada@example.com', role }));
  return renderRoute('/');
}

/** The links of the introduction, once the session is known. */
async function heroLinks() {
  const main = screen.getByRole('main');
  await within(main).findByRole('link', { name: 'Browse jobs' });
  const hero = within(main).getByRole('heading', { level: 1 }).closest('section');
  if (!hero) {
    throw new Error('The introduction is missing.');
  }
  return within(hero)
    .getAllByRole('link')
    .map((link) => [link.textContent, link.getAttribute('href')]);
}

describe('HomePage', () => {
  it('invites guests to browse jobs or create an account', async () => {
    renderRoute('/');

    expect(await heroLinks()).toEqual([
      ['Browse jobs', '/jobs'],
      ['Create an account', '/register'],
    ]);
  });

  it('offers candidates their applications', async () => {
    renderAs('Candidate');

    await screen.findByRole('button', { name: 'Log out' });
    expect(await heroLinks()).toEqual([
      ['Browse jobs', '/jobs'],
      ['My applications', '/applications'],
    ]);
  });

  it('offers employers to post and manage jobs', async () => {
    renderAs('Employer');

    await screen.findByRole('button', { name: 'Log out' });
    expect(await heroLinks()).toEqual([
      ['Browse jobs', '/jobs'],
      ['Post a job', '/employer/jobs/new'],
      ['Manage my jobs', '/employer/jobs'],
    ]);
  });

  it('explains the candidate and employer workflows in order', () => {
    renderRoute('/');

    const overview = screen.getByRole('region', { name: 'How JobBoard works' });
    for (const [audience, firstStep] of [
      ['For candidates', 'Search open jobs'],
      ['For employers', 'Post a job'],
    ] as const) {
      const card = within(overview).getByRole('region', { name: audience });
      const steps = within(card).getAllByRole('listitem');
      expect(steps).toHaveLength(3);
      expect(steps[0]).toHaveTextContent(firstStep);
    }
  });

  it('shows the service status and has no detectable accessibility violations', async () => {
    renderRoute('/');

    const status = screen.getByRole('region', { name: 'Service status' });
    expect(await within(status).findByText('All systems operational')).toBeInTheDocument();
    await expectNoAccessibilityViolations();
  });
});
