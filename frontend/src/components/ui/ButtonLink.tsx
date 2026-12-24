import { Link, type LinkProps } from 'react-router';

import { classNames } from '../../utils/classNames';
import styles from './Button.module.css';

/** A navigation link styled as the primary call-to-action button. */
export function ButtonLink({ className, ...linkProps }: LinkProps) {
  return <Link className={classNames(styles.button, className)} {...linkProps} />;
}
