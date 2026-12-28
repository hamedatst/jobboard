import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { useApiResource } from './useApiResource';

function deferred<T>() {
  let resolve: (value: T) => void = () => undefined;
  const promise = new Promise<T>((settle) => {
    resolve = settle;
  });
  return { promise, resolve };
}

describe('useApiResource', () => {
  it('loads data for the key and reports success', async () => {
    const load = vi.fn((signal: AbortSignal) => Promise.resolve({ signal, value: 'data' }));

    const { result } = renderHook(() => useApiResource('a', load));

    expect(result.current.state).toEqual({ status: 'loading', previousData: undefined });
    await waitFor(() => {
      expect(result.current.state).toMatchObject({ status: 'success', data: { value: 'data' } });
    });
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('waits while the key is null', () => {
    const load = vi.fn(() => Promise.resolve('data'));

    const { result } = renderHook(() => useApiResource(null, load));

    expect(result.current.state.status).toBe('loading');
    expect(load).not.toHaveBeenCalled();
  });

  it('keeps the previous data while the next key loads and cancels outdated requests', async () => {
    const requests = new Map<string, ReturnType<typeof deferred<string>>>();
    const signals: AbortSignal[] = [];
    const { result, rerender } = renderHook(
      ({ key }) =>
        useApiResource(key, (signal) => {
          signals.push(signal);
          const request = deferred<string>();
          requests.set(key, request);
          return request.promise;
        }),
      { initialProps: { key: 'page-1' } },
    );
    await act(async () => {
      requests.get('page-1')?.resolve('first page');
      await Promise.resolve();
    });

    rerender({ key: 'page-2' });
    expect(result.current.state).toEqual({ status: 'loading', previousData: 'first page' });

    rerender({ key: 'page-3' });
    expect(signals[1]?.aborted).toBe(true);
    await act(async () => {
      requests.get('page-2')?.resolve('outdated page');
      requests.get('page-3')?.resolve('third page');
      await Promise.resolve();
    });

    expect(result.current.state).toEqual({ status: 'success', data: 'third page' });
  });

  it('reports errors and loads again on reload', async () => {
    let attempt = 0;
    const { result } = renderHook(() =>
      useApiResource('a', () => {
        attempt += 1;
        return attempt === 1 ? Promise.reject(new Error('offline')) : Promise.resolve('data');
      }),
    );
    await waitFor(() => {
      expect(result.current.state.status).toBe('error');
    });

    act(() => {
      result.current.reload();
    });

    await waitFor(() => {
      expect(result.current.state).toEqual({ status: 'success', data: 'data' });
    });
  });

  it('replaces loaded data', async () => {
    const { result } = renderHook(() => useApiResource('a', () => Promise.resolve([1, 2])));
    await waitFor(() => {
      expect(result.current.state.status).toBe('success');
    });

    act(() => {
      result.current.updateData((items) => items.map((item) => item * 10));
    });

    expect(result.current.state).toEqual({ status: 'success', data: [10, 20] });
  });
});
