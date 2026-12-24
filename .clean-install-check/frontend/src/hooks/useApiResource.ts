import { useCallback, useEffect, useEffectEvent, useState } from 'react';

export type ResourceState<T> =
  /** `previousData`: the data of the last successful load, e.g. the previous page. */
  | { status: 'loading'; previousData: T | undefined }
  | { status: 'success'; data: T }
  | { status: 'error'; error: unknown };

interface Settled<T> {
  requestKey: string;
  outcome: { ok: true; data: T } | { ok: false; error: unknown };
}

export interface ApiResource<T> {
  state: ResourceState<T>;
  /** Loads the data again, e.g. after an error. */
  reload: () => void;
  /** Replaces the loaded data, e.g. with an item changed by the user. */
  updateData: (update: (data: T) => T) => void;
}

/**
 * Data loaded from the API for `key`: loaded when the component mounts and
 * whenever `key` changes; a newer request cancels the one in progress. A
 * `null` key defers loading (e.g. until the session is known). `load` must
 * return the data for the current `key`.
 */
export function useApiResource<T>(
  key: string | null,
  load: (signal: AbortSignal) => Promise<T>,
): ApiResource<T> {
  const [attempt, setAttempt] = useState(0);
  const [settled, setSettled] = useState<Settled<T> | null>(null);
  const requestKey = key === null ? null : `${String(attempt)}:${key}`;
  const loadCurrent = useEffectEvent(load);

  useEffect(() => {
    if (requestKey === null) {
      return;
    }
    const controller = new AbortController();
    loadCurrent(controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) {
          setSettled({ requestKey, outcome: { ok: true, data } });
        }
      },
      (error: unknown) => {
        if (!controller.signal.aborted) {
          setSettled({ requestKey, outcome: { ok: false, error } });
        }
      },
    );
    return () => {
      controller.abort();
    };
  }, [requestKey]);

  const reload = useCallback(() => {
    setAttempt((current) => current + 1);
  }, []);

  const updateData = useCallback((update: (data: T) => T) => {
    setSettled((current) =>
      current?.outcome.ok
        ? { ...current, outcome: { ok: true, data: update(current.outcome.data) } }
        : current,
    );
  }, []);

  return { state: stateOf(settled, requestKey), reload, updateData };
}

function stateOf<T>(settled: Settled<T> | null, requestKey: string | null): ResourceState<T> {
  if (settled?.requestKey !== requestKey) {
    return {
      status: 'loading',
      previousData: settled?.outcome.ok ? settled.outcome.data : undefined,
    };
  }
  return settled.outcome.ok
    ? { status: 'success', data: settled.outcome.data }
    : { status: 'error', error: settled.outcome.error };
}
