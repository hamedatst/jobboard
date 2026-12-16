import { classNames } from '../../lib/classNames';
import { SpinnerIcon } from './icons';
import styles from './Spinner.module.css';

/** A decorative rotating indicator; pair it with text that describes what is happening. */
export function Spinner({ className }: { className?: string }) {
  return <SpinnerIcon className={classNames(styles.spinner, className)} />;
}
