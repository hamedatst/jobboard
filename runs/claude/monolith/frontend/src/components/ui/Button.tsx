import type { ComponentProps, ReactNode } from 'react';
import { Link } from 'react-router';
import { classNames } from '../../lib/classNames';
import styles from './Button.module.css';

/** `primary` for the main action, `secondary` for others, `danger` for negative decisions. */
type ButtonVariant = 'primary' | 'secondary' | 'danger';

interface ButtonAppearance {
  variant?: ButtonVariant;
  /** Decorative icon shown before the label. */
  icon?: ReactNode;
}

function buttonClassName(variant: ButtonVariant, className: string | undefined): string {
  return classNames(styles.button, styles[variant], className);
}

export function Button({
  variant = 'primary',
  icon,
  className,
  type = 'button',
  children,
  ...props
}: ButtonAppearance & ComponentProps<'button'>) {
  return (
    <button type={type} className={buttonClassName(variant, className)} {...props}>
      {icon}
      {children}
    </button>
  );
}

/** A navigation link styled as a button, for primary calls to action. */
export function ButtonLink({
  variant = 'primary',
  icon,
  className,
  children,
  ...props
}: ButtonAppearance & ComponentProps<typeof Link>) {
  return (
    <Link className={buttonClassName(variant, className)} {...props}>
      {icon}
      {children}
    </Link>
  );
}
