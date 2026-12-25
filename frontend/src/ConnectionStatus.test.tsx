// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ConnectionStatus } from './ConnectionStatus';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('checks on load and can recover from a database outage on retry', async () => {
  const fetchMock = vi.fn()
    .mockResolvedValueOnce(Response.json({ status: 'unavailable' }, { status: 503 }))
    .mockResolvedValueOnce(Response.json({ status: 'ok' }));
  vi.stubGlobal('fetch', fetchMock);
  render(<ConnectionStatus />);
  const button = screen.getByRole<HTMLButtonElement>('button', { name: 'Check again' });
  expect(screen.getByRole('status').textContent).toContain('Checking connection');
  expect(button.disabled).toBe(true);
  await screen.findByText('Service unavailable');
  fireEvent.click(button);
  await screen.findByText('Connected');
  expect(fetchMock).toHaveBeenCalledTimes(2);
  expect(fetchMock).toHaveBeenCalledWith('/api/health', expect.objectContaining({ cache: 'no-store' }));
});

it('offers a retry when the API cannot be reached', async () => {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
  render(<ConnectionStatus />);
  await screen.findByText('Service unavailable');
  expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Check again' }).disabled).toBe(false);
});
