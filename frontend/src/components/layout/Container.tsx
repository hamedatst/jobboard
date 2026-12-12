import type { ComponentProps } from 'react';
import { classNames } from '../../lib/classNames';
import styles from './Container.module.css';

/** Centres content horizontally with responsive side padding. */
export function Container({ className, ...props }: ComponentProps<'div'>) {
  return <div className={classNames(styles.container, className)} {...props} />;
}
