import { classNames } from '../../utils/classNames';
import styles from './Button.module.css';

export type ButtonVariant = 'primary' | 'secondary';

export interface ButtonStyleProps {
  variant?: ButtonVariant;
  fullWidth?: boolean;
}

/** Class names shared by buttons and links that look like buttons. */
export function buttonClassName(
  { variant = 'primary', fullWidth = false }: ButtonStyleProps,
  className?: string,
): string {
  return classNames(styles.button, styles[variant], fullWidth && styles.fullWidth, className);
}
