import { useCallback, useEffect, useRef, useState } from "react";
import { ApiClientError } from "../api/client";
import { fetchHealth } from "../api/health";
import type { HealthViewState } from "../types/health";

const INITIAL_STATE: HealthViewState = {
  phase: "loading",
  isRefreshing: false,
  data: null,
  errorMessage: null,
  lastCheckedAt: null,
};

export function useHealthStatus() {
  const [state, setState] = useState<HealthViewState>(INITIAL_STATE);
  const abortControllerRef = useRef<AbortController | null>(null);

  const loadHealth = useCallback(async (isManualRefresh: boolean) => {
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setState((prev) => ({
      ...prev,
      phase: prev.data === null && prev.phase !== "error" ? "loading" : prev.phase,
      isRefreshing: isManualRefresh || prev.data !== null || prev.phase === "error",
    }));

    try {
      const outcome = await fetchHealth(controller.signal);
      if (controller.signal.aborted) {
        return;
      }
      const isHealthy = outcome.httpStatus === 200 && outcome.payload.status === "ok";
      setState({
        phase: isHealthy ? "healthy" : "degraded",
        isRefreshing: false,
        data: outcome.payload,
        errorMessage: isHealthy
          ? null
          : "The backend API is reachable, but PostgreSQL is currently unavailable.",
        lastCheckedAt: outcome.payload.timestamp,
      });
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") {
        return;
      }
      const message =
        error instanceof ApiClientError
          ? error.message
          : "Unable to verify backend connectivity right now.";
      setState((prev) => ({
        phase: "error",
        isRefreshing: false,
        data: null,
        errorMessage: message,
        lastCheckedAt: prev.lastCheckedAt,
      }));
    }
  }, []);

  useEffect(() => {
    void loadHealth(false);
    return () => {
      abortControllerRef.current?.abort();
    };
  }, [loadHealth]);

  const refresh = useCallback(() => {
    void loadHealth(true);
  }, [loadHealth]);

  return {
    ...state,
    refresh,
  };
}
