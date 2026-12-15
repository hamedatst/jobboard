import { useCallback, useEffect, useState } from 'react';
import { isAbortError } from '../api/client';

export type RemoteData<T> =
  { status: 'loading' } | { status: 'error'; error: unknown } | { status: 'success'; data: T };

/**
 * Loads data whenever `key` changes, cancelling the previous request. `load` is read when the
 * key changes, so it may close over the values the key is derived from.
 *
 * Returns the current state, a `retry` function, and `setData` for local updates after a
 * successful change (e.g. a job that was just closed).
 */
export function useRemoteData<T>(key: string, load: (signal: AbortSignal) => Promise<T>) {
  const [request, setRequest] = useState({ key, attempt: 0 });
  const [state, setState] = useState<RemoteData<T>>({ status: 'loading' });

  // Restart in the same render when the key changes, so stale data is never shown.
  if (request.key !== key) {
    setRequest({ key, attempt: 0 });
    setState({ status: 'loading' });
  }

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal).then(
      (data) => {
        setState({ status: 'success', data });
      },
      (error: unknown) => {
        if (!isAbortError(error)) {
          setState({ status: 'error', error });
        }
      },
    );
    return () => {
      controller.abort();
    };
    // `load` is intentionally excluded: the key identifies what to load.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request]);

  const retry = useCallback(() => {
    setState({ status: 'loading' });
    setRequest((current) => ({ ...current, attempt: current.attempt + 1 }));
  }, []);

  const setData = useCallback((data: T) => {
    setState({ status: 'success', data });
  }, []);

  return { state, retry, setData };
}
