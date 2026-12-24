import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { installFakeBackend, type FakeBackend } from '../test/fakeBackend';
import { HEALTH_REFRESH_INTERVAL_MS, useServiceHealth } from './useServiceHealth';

/** A short interval keeps the polling tests fast while using real timers. */
const TEST_INTERVAL_MS = 30;

function healthRequests(backend: FakeBackend) {
  return backend.requestsTo('GET /api/health');
}

describe('useServiceHealth', () => {
  it('refreshes every 30 seconds by default', () => {
    expect(HEALTH_REFRESH_INTERVAL_MS).toBe(30_000);
  });

  it('checks the health on mount and reports the result with its time', async () => {
    const backend = installFakeBackend();

    const { result } = renderHook(() => useServiceHealth());

    expect(result.current.isChecking).toBe(true);
    expect(result.current.report).toBeNull();
    await waitFor(() => {
      expect(result.current.isChecking).toBe(false);
    });
    expect(result.current.report).toMatchObject({ backend: 'available', database: 'available' });
    expect(result.current.report?.checkedAt).toBeInstanceOf(Date);
    expect(healthRequests(backend)).toHaveLength(1);
  });

  it('checks again periodically and follows changes of the health', async () => {
    const backend = installFakeBackend();
    const { result } = renderHook(() => useServiceHealth(TEST_INTERVAL_MS));
    await waitFor(() => {
      expect(result.current.report?.database).toBe('available');
    });

    backend.setDatabaseAvailable(false);
    await waitFor(() => {
      expect(result.current.report?.database).toBe('unavailable');
    });

    backend.setDatabaseAvailable(true);
    await waitFor(() => {
      expect(result.current.report?.database).toBe('available');
    });
    expect(healthRequests(backend).length).toBeGreaterThanOrEqual(3);
  });

  it('checks again immediately on request', async () => {
    const backend = installFakeBackend();
    const { result } = renderHook(() => useServiceHealth());
    await waitFor(() => {
      expect(result.current.isChecking).toBe(false);
    });
    backend.setDatabaseAvailable(false);

    act(() => {
      result.current.refresh();
    });

    expect(result.current.isChecking).toBe(true);
    await waitFor(() => {
      expect(result.current.report?.database).toBe('unavailable');
    });
    expect(healthRequests(backend)).toHaveLength(2);
  });

  it('stops checking when the status is no longer displayed', async () => {
    const backend = installFakeBackend();
    const { result, unmount } = renderHook(() => useServiceHealth(TEST_INTERVAL_MS));
    await waitFor(() => {
      expect(result.current.isChecking).toBe(false);
    });

    unmount();
    const requestCount = healthRequests(backend).length;
    await new Promise((resolve) => setTimeout(resolve, TEST_INTERVAL_MS * 4));

    expect(healthRequests(backend)).toHaveLength(requestCount);
  });
});
