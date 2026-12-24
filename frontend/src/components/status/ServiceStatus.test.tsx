import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { expectNoAccessibilityViolations } from '../../test/axe';
import { installFakeBackend, jsonResponse } from '../../test/fakeBackend';
import { renderRoute } from '../../test/renderRoute';

function statusPanel() {
  return screen.getByRole('region', { name: 'Service status' });
}

/** The value shown for `term` ("Backend" or "Database") in the panel. */
function availabilityOf(term: string) {
  return within(statusPanel()).getByText(term, { selector: 'dt' }).nextElementSibling;
}

describe('service status on the home page (M1 health workflow)', () => {
  it('shows the health result of a healthy backend', async () => {
    const backend = installFakeBackend();
    renderRoute('/');

    expect(within(statusPanel()).getByText('Checking the service status…')).toBeInTheDocument();

    const summary = await within(statusPanel()).findByText('All systems operational');
    expect(summary.closest('[aria-live="polite"]')).not.toBeNull();
    expect(availabilityOf('Backend')).toHaveTextContent('Available');
    expect(availabilityOf('Database')).toHaveTextContent('Available');
    const checkedAt = within(statusPanel()).getByText(/^Last checked at/);
    expect(checkedAt.querySelector('time')).toHaveAttribute('datetime');
    expect(backend.requestsTo('GET /api/health')).toHaveLength(1);

    await expectNoAccessibilityViolations();
  });

  it('shows that the database is unavailable when the health check returns 503', async () => {
    const backend = installFakeBackend();
    backend.setDatabaseAvailable(false);
    renderRoute('/');

    expect(await within(statusPanel()).findByText('Database unavailable')).toBeInTheDocument();
    expect(availabilityOf('Backend')).toHaveTextContent('Available');
    expect(availabilityOf('Database')).toHaveTextContent('Unavailable');

    await expectNoAccessibilityViolations();
  });

  it.each([
    [
      'the network fails',
      () => {
        throw new TypeError('Failed to fetch');
      },
    ],
    ['the proxy reports 502', () => new Response('<html>Bad Gateway</html>', { status: 502 })],
  ])('shows that the service is unavailable when %s', async (_case, respond) => {
    const backend = installFakeBackend();
    backend.respondWith('GET /api/health', respond);
    renderRoute('/');

    expect(await within(statusPanel()).findByText('Service unavailable')).toBeInTheDocument();
    expect(availabilityOf('Backend')).toHaveTextContent('Unavailable');
    expect(availabilityOf('Database')).toHaveTextContent('Unknown');
    expect(statusPanel()).not.toHaveTextContent(/Bad Gateway|TypeError/);
  });

  it('shows an unknown status for an unexpected response', async () => {
    const backend = installFakeBackend();
    backend.respondWith('GET /api/health', () => jsonResponse(404, { detail: 'Not Found' }));
    renderRoute('/');

    expect(await within(statusPanel()).findByText('Status unknown')).toBeInTheDocument();
  });

  it('checks again on request and shows the recovery', async () => {
    const backend = installFakeBackend();
    backend.setDatabaseAvailable(false);
    const { user } = renderRoute('/');
    await within(statusPanel()).findByText('Database unavailable');

    backend.setDatabaseAvailable(true);
    await user.click(within(statusPanel()).getByRole('button', { name: 'Check again' }));

    expect(await within(statusPanel()).findByText('All systems operational')).toBeInTheDocument();
    expect(availabilityOf('Database')).toHaveTextContent('Available');
    expect(backend.requestsTo('GET /api/health')).toHaveLength(2);
  });

  it('marks the button as busy while a check is running', () => {
    renderRoute('/');

    const button = within(statusPanel()).getByRole('button', { name: 'Check again' });
    expect(button).toHaveAttribute('aria-disabled', 'true');
  });
});
