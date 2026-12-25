import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { ApiError, UNEXPECTED_ERROR_MESSAGE } from '../api/client';
import { useItemAction } from './useItemAction';

function deferred<T>() {
  let resolve: (value: T) => void = () => undefined;
  const promise = new Promise<T>((settle) => {
    resolve = settle;
  });
  return { promise, resolve };
}

describe('useItemAction', () => {
  it('marks the item as busy and reports the success message', async () => {
    const { result } = renderHook(() => useItemAction());
    const closing = deferred<string>();

    let running: Promise<void> = Promise.resolve();
    act(() => {
      running = result.current.run(7, () => closing.promise);
    });
    expect(result.current.pendingId).toBe(7);
    expect(result.current.successMessage).toBeNull();

    await act(async () => {
      closing.resolve('“Data Engineer” is now closed.');
      await running;
    });
    expect(result.current.pendingId).toBeNull();
    expect(result.current.successMessage).toBe('“Data Engineer” is now closed.');
    expect(result.current.errorFor(7)).toBeUndefined();
  });

  it('runs one action at a time', async () => {
    const { result } = renderHook(() => useItemAction());
    const first = deferred<string>();
    const second = vi.fn(() => Promise.resolve('second'));

    act(() => {
      void result.current.run(1, () => first.promise);
    });
    await act(async () => {
      await result.current.run(2, second);
    });

    expect(second).not.toHaveBeenCalled();
    expect(result.current.pendingId).toBe(1);
    await act(async () => {
      first.resolve('first');
      await first.promise;
    });
    expect(result.current.successMessage).toBe('first');
  });

  it('shows a failure next to its item only, without technical details', async () => {
    const { result } = renderHook(() => useItemAction());

    await act(async () => {
      await result.current.run(3, () =>
        Promise.reject(new ApiError(409, 'This job is closed and no longer accepts applications.')),
      );
    });
    expect(result.current.errorFor(3)).toBe(
      'This job is closed and no longer accepts applications.',
    );
    expect(result.current.errorFor(4)).toBeUndefined();
    expect(result.current.successMessage).toBeNull();

    await act(async () => {
      await result.current.run(4, () => Promise.reject(new TypeError('Failed to fetch')));
    });
    expect(result.current.errorFor(4)).toBe(UNEXPECTED_ERROR_MESSAGE);
    // A new action replaces the outcome of the previous one.
    expect(result.current.errorFor(3)).toBeUndefined();
  });

  it('confirms an action that needed no request', () => {
    const { result } = renderHook(() => useItemAction());

    act(() => {
      result.current.succeed(5, 'The application is already marked as Reviewed.');
    });

    expect(result.current.successMessage).toBe('The application is already marked as Reviewed.');
    expect(result.current.pendingId).toBeNull();
  });
});
