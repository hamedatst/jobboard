import { useCallback, useEffect, useRef } from 'react';

/**
 * Keeps keyboard focus in the content when it is replaced while loading, e.g. after moving to
 * another page of a list or retrying a failed request: the link or button that was used
 * disappears, so focus moves to the heading of whatever appears next.
 *
 * A change of `trigger` (such as the page number) or a call to `request()` arms the move;
 * pass `focusTarget` as the `ref` of every heading that can appear next.
 */
export function useFocusAfterChange(trigger: unknown) {
  const armed = useRef(false);
  const previous = useRef(trigger);

  useEffect(() => {
    if (!Object.is(previous.current, trigger)) {
      previous.current = trigger;
      armed.current = true;
    }
  }, [trigger]);

  const request = useCallback(() => {
    armed.current = true;
  }, []);

  const focusTarget = useCallback((node: HTMLElement | null) => {
    if (node && armed.current) {
      armed.current = false;
      node.focus();
    }
  }, []);

  return { focusTarget, request };
}
