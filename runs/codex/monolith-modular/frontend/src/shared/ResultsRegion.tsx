import { type ReactNode, useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';

export function ResultsRegion({ label, children }: { label: string; children: ReactNode }) {
  const { search } = useLocation();
  const previous = useRef(search);
  const region = useRef<HTMLElement>(null);

  useEffect(() => {
    if (previous.current !== search) region.current?.focus();
    previous.current = search;
  }, [search]);

  return <section className="results-region" aria-label={label} tabIndex={-1} ref={region}>
    {children}
  </section>;
}
