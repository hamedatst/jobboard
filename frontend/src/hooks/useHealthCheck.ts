import { useCallback, useEffect, useState } from "react";

import { ApiError } from "../api/client";
import { fetchHealthStatus } from "../api/health";
import type { HealthCheckState } from "../types/health";

interface UseHealthCheckResult extends HealthCheckState {
  refresh: () => void;
}

export function useHealthCheck(): UseHealthCheckResult {
  const [state, setState] = useState<HealthCheckState>({
    status: "loading",
    data: null,
    errorMessage: null,
    checkedAt: null,
  });

  const runCheck = useCallback(async (signal?: AbortSignal) => {
    setState((prev) => ({
      ...prev,
      status: "loading",
      errorMessage: null,
    }));

    try {
      const data = await fetchHealthStatus(signal);
      if (signal?.aborted) {
        return;
      }

      const timestamp = new Date().toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      });

      if (data.status === "ok" && data.database === "ok") {
        setState({
          status: "healthy",
          data,
          errorMessage: null,
          checkedAt: timestamp,
        });
      } else {
        setState({
          status: "unavailable",
          data,
          errorMessage: "The PostgreSQL database is currently unavailable.",
          checkedAt: timestamp,
        });
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") {
        return;
      }

      const timestamp = new Date().toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      });

      const message =
        error instanceof ApiError && error.status === 503
          ? "The backend API is reachable, but the PostgreSQL database is currently unavailable."
          : "Unable to connect to the backend service. Please verify the local stack is running and try again.";

      setState({
        status: "unavailable",
        data: null,
        errorMessage: message,
        checkedAt: timestamp,
      });
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void runCheck(controller.signal);
    return () => controller.abort();
  }, [runCheck]);

  const refresh = useCallback(() => {
    void runCheck();
  }, [runCheck]);

  return {
    ...state,
    refresh,
  };
}
