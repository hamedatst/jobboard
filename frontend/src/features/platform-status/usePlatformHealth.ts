import { useCallback, useEffect, useState } from 'react';

import { fetchPlatformHealth } from '../../api/healthApi';
import type { PlatformHealth } from '../../types/health';

export type PlatformHealthState =
  | { status: 'loading' }
  | { status: 'success'; health: PlatformHealth; checkedAt: Date }
  | { status: 'error'; checkedAt: Date };

interface UsePlatformHealthResult {
  state: PlatformHealthState;
  /** True while a request is in flight (including re-checks that keep the last result). */
  isChecking: boolean;
  refresh: () => void;
}

/** Loads the aggregated platform health and allows re-checking on demand. */
export function usePlatformHealth(): UsePlatformHealthResult {
  const [state, setState] = useState<PlatformHealthState>({ status: 'loading' });
  const [isChecking, setIsChecking] = useState(true);
  const [requestId, setRequestId] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    fetchPlatformHealth(controller.signal)
      .then((health) => {
        if (!controller.signal.aborted) {
          setState({ status: 'success', health, checkedAt: new Date() });
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setState({ status: 'error', checkedAt: new Date() });
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsChecking(false);
        }
      });
    return () => {
      controller.abort();
    };
  }, [requestId]);

  const refresh = useCallback(() => {
    setIsChecking(true);
    setRequestId((id) => id + 1);
  }, []);

  return { state, isChecking, refresh };
}
