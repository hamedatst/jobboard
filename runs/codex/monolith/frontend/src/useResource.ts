import { useEffect, useState } from "react";
import { ApiError } from "./api";

type Result<T> =
  { state: "loading" } | { state: "error"; error: ApiError } | { state: "ready"; data: T };

export function useResource<T>(
  load: (path: string, signal: AbortSignal, token?: string) => Promise<T>,
  path: string,
  token?: string,
  logout?: (message: string) => void,
) {
  const [result, setResult] = useState<Result<T>>({ state: "loading" });
  const [version, setVersion] = useState(0);

  function reload() {
    setResult({ state: "loading" });
    setVersion((value) => value + 1);
  }

  useEffect(() => {
    const controller = new AbortController();
    setResult({ state: "loading" });
    load(path, controller.signal, token).then(
      (data) => {
        if (!controller.signal.aborted) setResult({ state: "ready", data });
      },
      (error: ApiError) => {
        if (controller.signal.aborted) return;
        if (error.status === 401 && logout) logout(error.message);
        else setResult({ state: "error", error });
      },
    );
    return () => controller.abort();
  }, [load, path, token, logout, version]);

  return { result, reload };
}
