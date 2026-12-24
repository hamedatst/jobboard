import { type RefObject, useCallback, useRef } from 'react';

/** A ref to an element (made focusable with `tabIndex={-1}`) and a function that focuses it. */
export function useFocusTarget<T extends HTMLElement>(): [RefObject<T | null>, () => void] {
  const ref = useRef<T>(null);
  const focus = useCallback(() => {
    ref.current?.focus();
  }, []);
  return [ref, focus];
}
