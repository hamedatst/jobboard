import type { ComponentProps } from 'react';
import { classNames } from '../../lib/classNames';
import styles from './Card.module.css';

/** A bordered surface that groups related content into a labelled section. */
export function Card({ className, ...props }: ComponentProps<'section'>) {
  return <section className={classNames(styles.card, className)} {...props} />;
}
