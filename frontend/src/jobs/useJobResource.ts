import { useEffect, useState } from 'react';
import { type EmployerAccess, JobsError, jobErrorMessage } from './api';

type Result<T> = { data: T; error?: never } | { error: string; data?: never };

export function useJobResource<T>(
  path: string, load: (path: string, signal: AbortSignal, token?: string) => Promise<T>,
  access?: EmployerAccess,
) {
  const [attempt, setAttempt] = useState(0);
  const [response, setResponse] = useState<{ path: string; token?: string; attempt: number; result: Result<T> }>();
  const token = access?.token;
  const logout = access?.logout;
  useEffect(() => {
    const controller = new AbortController();
    function finish(result: Result<T>) {
      if (!controller.signal.aborted) setResponse({ path, token, attempt, result });
    }
    load(path, controller.signal, token).then(data => finish({ data })).catch((reason: unknown) => {
      if (controller.signal.aborted) return;
      if (reason instanceof JobsError && reason.status === 401 && logout) logout();
      else finish({ error: jobErrorMessage(reason) });
    });
    return () => controller.abort();
  }, [path, token, logout, load, attempt]);
  const result = response?.path === path && response.token === token && response.attempt === attempt
    ? response.result : undefined;
  return { data: result?.data, error: result?.error, retry: () => setAttempt(value => value + 1) };
}
