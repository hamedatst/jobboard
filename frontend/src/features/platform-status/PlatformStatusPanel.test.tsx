import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import {
  DEGRADED_PLATFORM,
  HEALTHY_PLATFORM,
  jsonResponse,
  mockFetch,
} from '../../test/fetchMocks';
import { PlatformStatusPanel } from './PlatformStatusPanel';

function serviceCard(label: string): HTMLElement {
  const card = screen.getByRole('heading', { level: 3, name: label }).closest('li');
  if (!card) {
    throw new Error(`No status card found for ${label}`);
  }
  return card;
}

describe('PlatformStatusPanel', () => {
  it('shows a loading state, then reports that all services are operational', async () => {
    mockFetch(jsonResponse(200, HEALTHY_PLATFORM));
    render(<PlatformStatusPanel />);

    expect(screen.getByRole('status')).toHaveTextContent('Checking platform status…');
    expect(await screen.findByText('All services are operational')).toBeInTheDocument();

    expect(screen.getAllByRole('listitem')).toHaveLength(3);
    expect(within(serviceCard('Accounts')).getByText('Operational')).toBeVisible();
    expect(within(serviceCard('Accounts')).getByText('Connected')).toBeVisible();
    expect(screen.getAllByText('Operational')).toHaveLength(3);
    expect(screen.getByText(/Last checked at/)).toBeInTheDocument();
  });

  it('identifies unavailable services with text, not colour alone', async () => {
    mockFetch(jsonResponse(503, DEGRADED_PLATFORM));
    render(<PlatformStatusPanel />);

    expect(await screen.findByText('Some services are unavailable')).toBeInTheDocument();
    const jobs = within(serviceCard('Jobs'));
    expect(jobs.getByText('Unavailable', { selector: 'span' })).toBeVisible();
    expect(jobs.getByText('Unavailable', { selector: 'strong' })).toBeVisible();
    expect(within(serviceCard('Accounts')).getByText('Operational')).toBeVisible();
  });

  it('shows an understandable error and recovers when checking again', async () => {
    const user = userEvent.setup();
    mockFetch(new TypeError('Failed to fetch'), jsonResponse(200, HEALTHY_PLATFORM));
    render(<PlatformStatusPanel />);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Status unavailable');
    expect(alert).not.toHaveTextContent('Failed to fetch');

    await user.click(screen.getByRole('button', { name: 'Check again' }));

    expect(await screen.findByText('All services are operational')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('marks the re-check button as busy while a check is running', () => {
    mockFetch(jsonResponse(200, HEALTHY_PLATFORM));
    render(<PlatformStatusPanel />);

    const button = screen.getByRole('button', { name: 'Checking…' });
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button).toBeEnabled();
  });
});
