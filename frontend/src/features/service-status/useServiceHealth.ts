import { useCallback, useEffect, useState } from 'react';
import { fetchServiceHealth } from '../../api/health';
import type { ServiceHealth } from '../../types/health';

export type ServiceHealthState =
  { status: 'checking' } | { status: 'ready'; health: ServiceHealth; checkedAt: Date };

interface UseServiceHealthResult {
  state: ServiceHealthState;
  /** Starts a new check, cancelling one that is still in progress. */
  refresh: () => void;
}

/** Loads the service health on mount and whenever `refresh` is called. */
export function useServiceHealth(): UseServiceHealthResult {
  const [state, setState] = useState<ServiceHealthState>({ status: 'checking' });
  const [checkNumber, setCheckNumber] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    fetchServiceHealth(controller.signal).then(
      (health) => {
        if (!controller.signal.aborted) {
          setState({ status: 'ready', health, checkedAt: new Date() });
        }
      },
      () => {
        // Only an aborted request rejects: a newer check or unmount superseded this one.
      },
    );
    return () => {
      controller.abort();
    };
  }, [checkNumber]);

  const refresh = useCallback(() => {
    setState({ status: 'checking' });
    setCheckNumber((current) => current + 1);
  }, []);

  return { state, refresh };
}
