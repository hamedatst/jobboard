import type { ReactNode } from 'react';

import { cx } from '../../utils/classNames';
import styles from './Alert.module.css';
import { AlertTriangleIcon, CheckCircleIcon, InfoCircleIcon, XCircleIcon } from './icons';

export type AlertTone = 'info' | 'success' | 'warning' | 'error';

const ICONS = {
  info: InfoCircleIcon,
  success: CheckCircleIcon,
  warning: AlertTriangleIcon,
  error: XCircleIcon,
} satisfies Record<AlertTone, unknown>;

interface AlertProps {
  tone: AlertTone;
  title: string;
  children?: ReactNode;
}

/**
 * Feedback message. Errors use `role="alert"` (assertive); other tones use
 * `role="status"` (polite). The tone is conveyed by the icon and title text, not colour alone.
 */
export function Alert({ tone, title, children }: AlertProps) {
  const Icon = ICONS[tone];
  return (
    <div className={cx(styles.alert, styles[tone])} role={tone === 'error' ? 'alert' : 'status'}>
      <Icon className={styles.icon} />
      <div className={styles.content}>
        <p className={styles.title}>{title}</p>
        {children && <div className={styles.body}>{children}</div>}
      </div>
    </div>
  );
}
