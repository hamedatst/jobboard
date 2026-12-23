import type { ComponentType } from 'react';

import { cx } from '../../utils/classNames';
import { CheckCircleIcon, HelpCircleIcon, XCircleIcon } from './icons';
import styles from './StatusBadge.module.css';

export type StatusTone = 'positive' | 'negative' | 'neutral';

const ICONS = {
  positive: CheckCircleIcon,
  negative: XCircleIcon,
  neutral: HelpCircleIcon,
} satisfies Record<StatusTone, unknown>;

interface StatusBadgeProps {
  tone: StatusTone;
  label: string;
  /** Replaces the tone's default icon. */
  icon?: ComponentType<{ className?: string }>;
}

/** Compact status indicator combining an icon, a text label and a colour. */
export function StatusBadge({ tone, label, icon }: StatusBadgeProps) {
  const Icon = icon ?? ICONS[tone];
  return (
    <span className={cx(styles.badge, styles[tone])}>
      <Icon className={styles.icon} />
      {label}
    </span>
  );
}
