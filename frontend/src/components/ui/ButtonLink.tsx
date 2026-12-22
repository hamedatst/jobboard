import { Link, type LinkProps } from 'react-router';

import { cx } from '../../utils/classNames';
import type { ButtonSize, ButtonVariant } from './Button';
import styles from './Button.module.css';

interface ButtonLinkProps extends LinkProps {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

/** A navigation link styled like a button. */
export function ButtonLink({
  variant = 'primary',
  size = 'medium',
  className,
  ...props
}: ButtonLinkProps) {
  return (
    <Link {...props} className={cx(styles.button, styles[variant], styles[size], className)} />
  );
}
