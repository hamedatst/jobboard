import type { ComponentType } from 'react';
import { classNames } from '../../lib/classNames';
import { CheckCircleIcon, ClockIcon, MinusCircleIcon, XCircleIcon } from './icons';
import { Spinner } from './Spinner';
import styles from './StatusBadge.module.css';

export type StatusTone = 'success' | 'danger' | 'neutral' | 'pending' | 'info';

const TONE_ICONS: Record<StatusTone, ComponentType<{ className?: string }>> = {
  success: CheckCircleIcon,
  danger: XCircleIcon,
  neutral: MinusCircleIcon,
  pending: Spinner,
  info: ClockIcon,
};

interface StatusBadgeProps {
  tone: StatusTone;
  /** Visible text describing the status; colour and icon only reinforce it. */
  label: string;
}

export function StatusBadge({ tone, label }: StatusBadgeProps) {
  const Icon = TONE_ICONS[tone];
  return (
    <span className={classNames(styles.badge, styles[tone])}>
      <Icon className={styles.icon} />
      {label}
    </span>
  );
}
