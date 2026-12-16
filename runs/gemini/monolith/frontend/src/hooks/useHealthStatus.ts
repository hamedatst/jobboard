import { useCallback, useEffect, useRef, useState } from "react";
import { fetchHealthStatus } from "../api/health";
import type { HealthState } from "../types/health";

const INITIAL_STATE: HealthState = {
  viewStatus: "loading",
  data: null,
  httpStatus: null,
  errorMessage: null,
};

export interface UseHealthStatusResult {
  state: HealthState;
  refresh: () => void;
}

export function useHealthStatus(): UseHealthStatusResult {
  const [state, setState] = useState<HealthState>(INITIAL_STATE);
  const abortControllerRef = useRef<AbortController | null>(null);

  const loadHealth = useCallback(async () => {
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setState((prev) => ({
      ...prev,
      viewStatus: "loading",
      errorMessage: null,
    }));

    try {
      const result = await fetchHealthStatus(controller.signal);
      if (controller.signal.aborted) {
        return;
      }

      const isHealthy = result.httpStatus === 200 && result.payload.status === "ok";
      setState({
        viewStatus: isHealthy ? "healthy" : "degraded",
        data: result.payload,
        httpStatus: result.httpStatus,
        errorMessage: isHealthy
          ? null
          : "The API is reachable, but the PostgreSQL database is currently unavailable.",
      });
    } catch (error: unknown) {
      if (error instanceof DOMException && error.name === "AbortError") {
        return;
      }
      if (controller.signal.aborted) {
        return;
      }

      setState({
        viewStatus: "unreachable",
        data: null,
        httpStatus: null,
        errorMessage:
          "Unable to reach the JobBoard backend API. Verify that the backend service is running and try again.",
      });
    }
  }, []);

  useEffect(() => {
    void loadHealth();
    return () => {
      abortControllerRef.current?.abort();
    };
  }, [loadHealth]);

  return {
    state,
    refresh: () => {
      void loadHealth();
    },
  };
}
