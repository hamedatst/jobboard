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

  it('updates loaded data in place without loading it again', async () => {
    const load = vi.fn(() => Promise.resolve([1, 2, 3]));
    const { result } = renderHook(() => useResource('a', load));
    await waitFor(() => {
      expect(result.current.state.status).toBe('success');
    });

    act(() => {
      result.current.update((items) => items.map((item) => item * 10));
    });

    expect(result.current.state).toEqual({ status: 'success', data: [10, 20, 30] });
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('ignores updates while loading or after a failure', async () => {
    const request = deferred<string>();
    const { result } = renderHook(() => useResource('a', () => request.promise));

    act(() => {
      result.current.update(() => 'too early');
    });
    expect(result.current.state).toEqual({ status: 'loading' });

    await act(async () => {
      request.reject(new Error('offline'));
      await request.promise.catch(() => undefined);
    });
    act(() => {
      result.current.update(() => 'too late');
    });

    expect(result.current.state.status).toBe('error');
  });

  it('drops updates made to data of a previous key', async () => {
    const { result, rerender } = renderHook(
      ({ key }: { key: string }) => useResource(key, () => Promise.resolve(key)),
      { initialProps: { key: 'a' } },
    );
    await waitFor(() => {
      expect(result.current.state).toEqual({ status: 'success', data: 'a' });
    });
    const updateA = result.current.update;

    rerender({ key: 'b' });
    await waitFor(() => {
      expect(result.current.state).toEqual({ status: 'success', data: 'b' });
    });
    act(() => {
      updateA(() => 'changed a');
    });

    expect(result.current.state).toEqual({ status: 'success', data: 'b' });
  });
});
