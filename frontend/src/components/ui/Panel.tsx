import { type ReactNode, type Ref, useId } from 'react';

import { cx } from '../../utils/classNames';
import styles from './Panel.module.css';

interface PanelProps {
  title: string;
  children: ReactNode;
  /** Makes the heading focusable (programmatically), e.g. to announce a new state. */
  headingRef?: Ref<HTMLHeadingElement>;
  className?: string;
}

/** A titled card-like region of a page, labelled by its `h2`. */
export function Panel({ title, children, headingRef, className }: PanelProps) {
  const titleId = useId();
  return (
    <section className={cx(styles.panel, className)} aria-labelledby={titleId}>
      <h2
        id={titleId}
        ref={headingRef}
        tabIndex={headingRef ? -1 : undefined}
        className={styles.title}
      >
        {title}
      </h2>
      {children}
    </section>
  );
}
