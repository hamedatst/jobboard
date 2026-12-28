import { classNames } from '../../utils/classNames';
import { CardList, type CardListLayout } from './CardList';
import styles from './ListSkeleton.module.css';

const PLACEHOLDER_COUNT = 3;

/**
 * Grey placeholder cards shown while a list loads for the first time, so that
 * the page keeps its shape. Decorative: the loading state itself is announced
 * by the list's status message.
 */
export function ListSkeleton({ layout }: { layout: CardListLayout }) {
  return (
    <div aria-hidden="true" className={styles.skeleton}>
      <CardList layout={layout}>
        {Array.from({ length: PLACEHOLDER_COUNT }, (_, index) => (
          // Identical placeholders: the position is their identity.
          <li key={index} className={styles.card}>
            <span className={classNames(styles.line, styles.title)} />
            <span className={classNames(styles.line, styles.short)} />
            <span className={classNames(styles.line, styles.long)} />
            <span className={classNames(styles.line, styles.medium)} />
          </li>
        ))}
      </CardList>
    </div>
  );
}
