import type { ComponentProps } from 'react';
import { classNames } from '../../lib/classNames';
import { AlertTriangleIcon, CheckCircleIcon, InfoIcon, XCircleIcon } from './icons';
import styles from './Alert.module.css';

export type AlertTone = 'danger' | 'warning' | 'success' | 'info';

const TONE_ICONS = {
  danger: XCircleIcon,
  warning: AlertTriangleIcon,
  success: CheckCircleIcon,
  info: InfoIcon,
} satisfies Record<AlertTone, unknown>;

interface AlertProps extends ComponentProps<'div'> {
  tone: AlertTone;
  title: string;
}

/**
 * An inline message that reports a problem or an outcome and explains what to do next.
 * The tone is conveyed by the icon and the wording as well as by colour.
 */
export function Alert({ tone, title, className, children, ...props }: AlertProps) {
  const Icon = TONE_ICONS[tone];
  return (
    <div className={classNames(styles.alert, styles[tone], className)} {...props}>
      <Icon className={styles.icon} />
      <div className={styles.content}>
        <p className={styles.title}>{title}</p>
        {children ? <div className={styles.body}>{children}</div> : null}
      </div>
    </div>
  );
}
