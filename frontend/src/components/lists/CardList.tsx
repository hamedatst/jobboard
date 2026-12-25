import type { ReactNode } from 'react';

import styles from './CardList.module.css';

/** `list`: one card per row (dashboards); `grid`: as many columns as fit (search results). */
export type CardListLayout = 'list' | 'grid';

interface CardListProps {
  layout: CardListLayout;
  /** The `<li>` elements of the list. */
  children: ReactNode;
}

/** An unstyled list of cards, laid out as a column or a responsive grid. */
export function CardList({ layout, children }: CardListProps) {
  return <ul className={styles[layout]}>{children}</ul>;
}
