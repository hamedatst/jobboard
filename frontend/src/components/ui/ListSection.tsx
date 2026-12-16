import { useId, type ComponentProps, type ReactNode, type Ref } from 'react';
import { classNames } from '../../lib/classNames';
import { formatNumber } from '../../lib/format';
import styles from './ListSection.module.css';

interface ListSectionProps {
  /** Section title, e.g. "Your jobs". */
  title: string;
  /** Total number of items across all pages, shown after the title. */
  count: number;
  /** Receives the heading, e.g. to move focus to it after loading another page. */
  headingRef?: Ref<HTMLHeadingElement>;
  children: ReactNode;
}

/** A labelled region for a list of items with its total count, e.g. on a dashboard. */
export function ListSection({ title, count, headingRef, children }: ListSectionProps) {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className={styles.section}>
      <h2
        id={headingId}
        ref={headingRef}
        tabIndex={headingRef ? -1 : undefined}
        className={styles.title}
      >
        {title} <span className={styles.count}>({formatNumber(count)})</span>
      </h2>
      {children}
    </section>
  );
}

/** An unstyled list whose items are separated by the standard gap. */
export function ItemList({ className, ...props }: ComponentProps<'ul'>) {
  return <ul className={classNames(styles.list, className)} {...props} />;
}

/** A list item presented as a card, e.g. one job or one application on a dashboard. */
export function ItemCard({ className, ...props }: ComponentProps<'li'>) {
  return <li className={classNames(styles.card, className)} {...props} />;
}
