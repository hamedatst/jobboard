import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { jsonResponse, mockFetch } from '../../test/http';
import { ServiceStatusPanel } from './ServiceStatusPanel';

const healthy = () => jsonResponse(200, { status: 'ok', database: 'ok' });

function statusOf(componentName: string): string {
  const term = screen.getByText(componentName, { selector: 'dt' });
  const row = term.parentElement;
  if (!row) {
    throw new Error(`No status row for ${componentName}`);
  }
  return within(row).getByRole('definition').textContent;
}

describe('ServiceStatusPanel', () => {
  it('shows a busy, announced checking state while the first check runs', () => {
    mockFetch('pending');

    render(<ServiceStatusPanel />);

    expect(screen.getByRole('region', { name: 'Service status' })).toHaveAttribute(
      'aria-busy',
      'true',
    );
    expect(statusOf('API')).toBe('Checking…');
    expect(statusOf('Database')).toBe('Checking…');
    expect(screen.getByRole('status')).toHaveTextContent('Checking service status…');
  });

  it('reports that all services are operational', async () => {
    mockFetch(healthy());

    render(<ServiceStatusPanel />);

    expect(await screen.findByRole('status')).toHaveTextContent(
      /All services are operational\. Last checked at .+\./,
    );
    expect(statusOf('API')).toBe('Operational');
    expect(statusOf('Database')).toBe('Operational');
    expect(screen.queryByText('Database unavailable')).not.toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Service status' })).toHaveAttribute(
      'aria-busy',
      'false',
    );
  });

  it('warns when the API is up but the database is unavailable', async () => {
    mockFetch(jsonResponse(503, { status: 'unavailable', database: 'unavailable' }));

    render(<ServiceStatusPanel />);

    expect(await screen.findByText('Database unavailable')).toBeInTheDocument();
    expect(statusOf('API')).toBe('Operational');
    expect(statusOf('Database')).toBe('Unavailable');
    expect(screen.getByRole('status')).toHaveTextContent(
      'The API is running, but the database is unavailable.',
    );
  });

  it('explains what to do when the API cannot be reached', async () => {
    mockFetch(new TypeError('Failed to fetch'));

    render(<ServiceStatusPanel />);

    expect(await screen.findByText('API unreachable')).toBeInTheDocument();
    expect(screen.getByText(/Make sure the backend service is running/)).toBeInTheDocument();
    expect(statusOf('API')).toBe('Unavailable');
    expect(statusOf('Database')).toBe('Unknown');
  });

  it('checks again when requested and shows the recovered status', async () => {
    const user = userEvent.setup();
    const fetchMock = mockFetch(
      jsonResponse(503, { status: 'unavailable', database: 'unavailable' }),
      healthy(),
    );
    render(<ServiceStatusPanel />);
    await screen.findByText('Database unavailable');

    await user.click(screen.getByRole('button', { name: 'Check again' }));

    expect(await screen.findByText(/All services are operational/)).toBeInTheDocument();
    expect(statusOf('Database')).toBe('Operational');
    expect(screen.queryByText('Database unavailable')).not.toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
