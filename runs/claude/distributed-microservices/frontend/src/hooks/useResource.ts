import { useCallback, useEffect, useEffectEvent, useState } from 'react';

export type ResourceState<T> =
  { status: 'loading' } | { status: 'success'; data: T } | { status: 'error'; error: unknown };

interface SettledRequest<T> {
  requestKey: string;
  state: Exclude<ResourceState<T>, { status: 'loading' }>;
}

interface ResourceOptions {
  /** Called when loading fails, e.g. to end a session the API rejected. */
  onError?: (error: unknown) => void;
}

/**
 * Loads data identified by `key` and loads it again whenever `key` changes or `retry` is
 * called. Superseded requests are aborted and their results ignored.
 *
 * The state is derived from the key of the last finished request, so a new key shows the
 * loading state in the same render instead of briefly showing stale data.
 */
export interface Resource<T> {
  state: ResourceState<T>;
  /** Loads the data again (e.g. after an error). */
  retry: () => void;
  /** Replaces the loaded data locally, e.g. with a record the user has just saved. */
  update: (change: (data: T) => T) => void;
}

export function useResource<T>(
  key: string,
  load: (signal: AbortSignal) => Promise<T>,
  { onError }: ResourceOptions = {},
): Resource<T> {
  const [attempt, setAttempt] = useState(0);
  const [settled, setSettled] = useState<SettledRequest<T> | null>(null);
  const requestKey = `${attempt}|${key}`;
  const loadData = useEffectEvent(load);
  const reportError = useEffectEvent((error: unknown) => {
    onError?.(error);
  });

  useEffect(() => {
    const controller = new AbortController();
    loadData(controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) {
          setSettled({ requestKey, state: { status: 'success', data } });
        }
      },
      (error: unknown) => {
        if (controller.signal.aborted) {
          return;
        }
        setSettled({ requestKey, state: { status: 'error', error } });
        reportError(error);
      },
    );
    return () => {
      controller.abort();
    };
  }, [requestKey]);

  const retry = useCallback(() => {
    setAttempt((count) => count + 1);
  }, []);

  const update = useCallback(
    (change: (data: T) => T) => {
      setSettled((current) =>
        current?.requestKey === requestKey && current.state.status === 'success'
          ? { requestKey, state: { status: 'success', data: change(current.state.data) } }
          : current,
      );
    },
    [requestKey],
  );

  const state: ResourceState<T> =
    settled?.requestKey === requestKey ? settled.state : { status: 'loading' };
  return { state, retry, update };
}
