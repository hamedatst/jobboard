import { useState, useRef, useEffect } from 'react';
import { ApiError, errorMessage } from '../shared/api';

export function useApplicationAction(logout: () => void) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);

  async function run<T>(send: (signal: AbortSignal) => Promise<T>, success: (value: T) => void) {
    if (active.current) return;
    const controller = new AbortController();
    active.current = controller;
    setError('');
    setPending(true);
    try {
      const result = await send(controller.signal);
      if (!controller.signal.aborted) success(result);
    } catch (reason) {
      if (controller.signal.aborted) return;
      if (reason instanceof ApiError && reason.status === 401) logout();
      else setError(errorMessage(reason));
    } finally {
      active.current = null;
      if (!controller.signal.aborted) setPending(false);
    }
  }
  return { pending, error, setError, run };
}
