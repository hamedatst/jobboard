import { useEffect, useRef, type RefObject } from 'react';

/**
 * Moves focus to `targetRef` whenever `value` changes after the first render,
 * e.g. to the results of a search when its URL changes.
 */
export function useFocusOnChange(targetRef: RefObject<HTMLElement | null>, value: string): void {
  const previousValue = useRef(value);

  useEffect(() => {
    if (previousValue.current === value) {
      return;
    }
    previousValue.current = value;
    targetRef.current?.focus();
  }, [value, targetRef]);
}
