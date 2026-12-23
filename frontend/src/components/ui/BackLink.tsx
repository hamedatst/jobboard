import { Link, type LinkProps } from 'react-router';

import { cx } from '../../utils/classNames';
import styles from './BackLink.module.css';
import { ArrowLeftIcon } from './icons';

/** Link back to the previous list or overview, shown above a page title. */
export function BackLink({ className, children, ...props }: LinkProps) {
  return (
    <Link {...props} className={cx(styles.backLink, className)}>
      <ArrowLeftIcon className={styles.icon} />
      {children}
    </Link>
  );
}
