import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { useResource } from './useResource';

/** A promise that the test settles explicitly. */
function deferred<T>() {
  let resolve: (value: T) => void = () => undefined;
  let reject: (reason: unknown) => void = () => undefined;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('useResource', () => {
  it('starts loading and then exposes the data', async () => {
    const { result } = renderHook(() => useResource('a', () => Promise.resolve('data')));

    expect(result.current.state).toEqual({ status: 'loading' });
    await waitFor(() => {
      expect(result.current.state).toEqual({ status: 'success', data: 'data' });
    });
  });

  it('shows the loading state as soon as the key changes and ignores superseded results', async () => {
    const requests = { a: deferred<string>(), b: deferred<string>() };
    const signals: AbortSignal[] = [];
    const { result, rerender } = renderHook(
      ({ key }: { key: 'a' | 'b' }) =>
        useResource(key, (signal) => {
          signals.push(signal);
          return requests[key].promise;
        }),
      { initialProps: { key: 'a' as 'a' | 'b' } },
    );

    rerender({ key: 'b' });
    expect(result.current.state).toEqual({ status: 'loading' });
    expect(signals[0]?.aborted).toBe(true);

    await act(async () => {
      requests.a.resolve('stale');
      requests.b.resolve('fresh');
      await requests.b.promise;
    });

    expect(result.current.state).toEqual({ status: 'success', data: 'fresh' });
  });

  it('reports failures and loads again on retry', async () => {
    const onError = vi.fn();
    const load = vi
      .fn<(signal: AbortSignal) => Promise<string>>()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce('data');
    const { result } = renderHook(() => useResource('a', load, { onError }));

    await waitFor(() => {
      expect(result.current.state.status).toBe('error');
    });
    expect(onError).toHaveBeenCalledWith(new Error('offline'));

    act(() => {
      result.current.retry();
    });
    expect(result.current.state).toEqual({ status: 'loading' });

    await waitFor(() => {
      expect(result.current.state).toEqual({ status: 'success', data: 'data' });
    });
    expect(load).toHaveBeenCalledTimes(2);
  });
});
