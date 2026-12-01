import { useEffect, useState } from "react";
import { apiRequest, protectedRequest, RequestError } from "./auth";

export function errorMessage(reason: unknown) {
  return reason instanceof RequestError ? reason.message : "Could not reach JobBoard. Please try again.";
}

export function useResource<T>(path: string, authenticated = false) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    const request = authenticated ? protectedRequest : apiRequest;
    setData(null);
    setError("");
    request<T>(path, { signal: controller.signal }).then(result => {
      if (!controller.signal.aborted) setData(result);
    }).catch(reason => {
      if (!controller.signal.aborted) setError(errorMessage(reason));
    });
    return () => controller.abort();
  }, [path, authenticated]);
  return { data, error };
}
