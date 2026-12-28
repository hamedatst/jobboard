import type { ReactNode } from 'react';

import { classNames } from '../../utils/classNames';
import styles from './StatusBadge.module.css';

export type StatusTone = 'neutral' | 'info' | 'success' | 'danger';

interface StatusBadgeProps {
  tone: StatusTone;
  /** The status word, e.g. "Published". */
  children: ReactNode;
  /** Read before the status by screen readers, e.g. "Application status". */
  label?: string;
  className?: string;
}

/**
 * A status shown as a pill. The text carries the meaning; the color and the
 * shape of the marker (filled, hollow, crossed) only reinforce it.
 */
export function StatusBadge({ tone, children, label = 'Status', className }: StatusBadgeProps) {
  return (
    <span className={classNames(styles.badge, styles[tone], className)}>
      <span className="visually-hidden">{label}: </span>
      {children}
    </span>
  );
}
