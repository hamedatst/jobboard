import type { ComponentProps } from 'react';
import { classNames } from '../../lib/classNames';
import { AlertTriangleIcon, XCircleIcon } from './icons';
import styles from './Alert.module.css';

export type AlertTone = 'danger' | 'warning';

const TONE_ICONS = {
  danger: XCircleIcon,
  warning: AlertTriangleIcon,
} satisfies Record<AlertTone, unknown>;

interface AlertProps extends ComponentProps<'div'> {
  tone: AlertTone;
  title: string;
}

/** An inline message that draws attention to a problem and explains what to do next. */
export function Alert({ tone, title, className, children, ...props }: AlertProps) {
  const Icon = TONE_ICONS[tone];
  return (
    <div className={classNames(styles.alert, styles[tone], className)} {...props}>
      <Icon className={styles.icon} />
      <div className={styles.content}>
        <p className={styles.title}>{title}</p>
        <div className={styles.body}>{children}</div>
      </div>
    </div>
  );
}
