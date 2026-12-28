import { useCallback, useEffect, useState } from 'react';

import { fetchServiceHealth } from '../api/health';
import type { ServiceHealth } from '../types/health';

/** How often the health is checked again while the status is displayed. */
export const HEALTH_REFRESH_INTERVAL_MS = 30_000;

export interface ServiceHealthReport extends ServiceHealth {
  checkedAt: Date;
}

/**
 * The current health of the backend: checked when the component mounts, again
 * `refreshIntervalMs` after each completed check, and on `refresh()`. A new
 * check cancels the one in progress.
 */
export function useServiceHealth(refreshIntervalMs = HEALTH_REFRESH_INTERVAL_MS) {
  const [report, setReport] = useState<ServiceHealthReport | null>(null);
  const [isChecking, setIsChecking] = useState(true);
  const [checkNumber, setCheckNumber] = useState(0);

  const refresh = useCallback(() => {
    setIsChecking(true);
    setCheckNumber((number) => number + 1);
  }, []);

  // Runs once per check (`checkNumber`).
  useEffect(() => {
    const controller = new AbortController();
    let nextCheck: number | undefined;

    function complete(health: ServiceHealth) {
      if (controller.signal.aborted) {
        return;
      }
      setReport({ ...health, checkedAt: new Date() });
      setIsChecking(false);
      nextCheck = window.setTimeout(refresh, refreshIntervalMs);
    }

    fetchServiceHealth(controller.signal).then(complete, () => {
      // Only an aborted check rejects; anything else counts as unknown.
      complete({ backend: 'unknown', database: 'unknown' });
    });

    return () => {
      controller.abort();
      window.clearTimeout(nextCheck);
    };
  }, [checkNumber, refresh, refreshIntervalMs]);

  return { report, isChecking, refresh };
}
