import type { ReactNode, Ref } from 'react';

import { classNames } from '../../utils/classNames';
import styles from './Alert.module.css';
import { StatusIcon } from './StatusIcon';

export type AlertVariant = 'error' | 'success' | 'info';

const TITLES: Record<AlertVariant, string> = {
  error: 'Error',
  success: 'Success',
  info: 'Information',
};

interface AlertProps {
  variant: AlertVariant;
  children: ReactNode;
  /** Adds a close button. */
  onDismiss?: () => void;
  /**
   * Whether the alert is a live region of its own (default). Set to `false`
   * inside a container that is already a live region.
   */
  announce?: boolean;
  className?: string;
  ref?: Ref<HTMLDivElement>;
}

/**
 * Inline message. Errors use `role="alert"` (announced immediately), other
 * variants `role="status"`. The meaning is conveyed by an icon and a hidden
 * label in addition to color.
 */
export function Alert({
  variant,
  children,
  onDismiss,
  announce = true,
  className,
  ref,
}: AlertProps) {
  const role = variant === 'error' ? 'alert' : 'status';
  return (
    <div
      ref={ref}
      role={announce ? role : undefined}
      tabIndex={-1}
      className={classNames(styles.alert, styles[variant], className)}
    >
      <StatusIcon variant={variant} className={styles.icon} />
      <div className={styles.content}>
        <span className="visually-hidden">{TITLES[variant]}: </span>
        {children}
      </div>
      {onDismiss && (
        <button type="button" className={styles.dismiss} onClick={onDismiss}>
          <span aria-hidden="true">×</span>
          <span className="visually-hidden">Dismiss message</span>
        </button>
      )}
    </div>
  );
}
