import { useEffect, useRef, useState } from "react";
import { ApiError } from "./api";

export function useMutation(logout: (message: string) => void) {
  const request = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  async function run<T>(action: (signal: AbortSignal) => Promise<T>) {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setError(null);
    try {
      const result = await action(controller.signal);
      if (!controller.signal.aborted) return result;
    } catch (failure) {
      if (controller.signal.aborted) return;
      const cause = failure instanceof ApiError ? failure : new ApiError(0);
      if (cause.status === 401) logout(cause.message);
      else setError(cause);
    } finally {
      request.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  return { busy, error, run, clearError: () => setError(null) };
}
