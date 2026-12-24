import type { ButtonHTMLAttributes, MouseEvent, Ref } from 'react';

import { cx } from '../../utils/classNames';
import styles from './Button.module.css';
import { Spinner } from './Spinner';

export type ButtonVariant = 'primary' | 'secondary';
export type ButtonSize = 'medium' | 'small';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Shows a spinner and ignores clicks while keeping the button focusable. */
  isLoading?: boolean;
  /** Label shown while loading, e.g. "Saving…". */
  loadingText?: string;
  ref?: Ref<HTMLButtonElement>;
}

export function Button({
  variant = 'primary',
  size = 'medium',
  isLoading = false,
  loadingText,
  className,
  children,
  onClick,
  type = 'button',
  ...rest
}: ButtonProps) {
  function handleClick(event: MouseEvent<HTMLButtonElement>) {
    if (isLoading) {
      event.preventDefault();
      return;
    }
    onClick?.(event);
  }

  return (
    <button
      {...rest}
      type={type}
      className={cx(styles.button, styles[variant], styles[size], className)}
      aria-disabled={isLoading || undefined}
      onClick={handleClick}
    >
      {isLoading && <Spinner />}
      <span className={styles.label}>{isLoading && loadingText ? loadingText : children}</span>
    </button>
  );
}
