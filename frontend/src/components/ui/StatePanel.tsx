import type { ReactNode, Ref } from 'react';
import { classNames } from '../../lib/classNames';
import styles from './StatePanel.module.css';

interface StatePanelProps {
  /** `danger` for failures; `neutral` for empty lists and similar situations. */
  tone?: 'neutral' | 'danger';
  /** Decorative icon above the title. */
  icon: ReactNode;
  title: string;
  /** Level of the title in the page outline: 2 directly below the page title, 3 in a section. */
  headingLevel?: 2 | 3;
  description?: ReactNode;
  /** Next steps, e.g. "Try again" or a link to start over. */
  actions?: ReactNode;
  /** `alert` announces a failure that replaces content the user was waiting for. */
  role?: 'alert';
  /** Receives the heading, e.g. to move focus to it when the panel replaces other content. */
  headingRef?: Ref<HTMLHeadingElement>;
}

/** An empty or failed state inside a page, explaining what happened and what to do next. */
export function StatePanel({
  tone = 'neutral',
  icon,
  title,
  headingLevel = 2,
  description,
  actions,
  role,
  headingRef,
}: StatePanelProps) {
  const Heading = headingLevel === 3 ? 'h3' : 'h2';

  return (
    <div className={classNames(styles.panel, styles[tone])} role={role}>
      <span className={styles.icon}>{icon}</span>
      <Heading ref={headingRef} tabIndex={headingRef ? -1 : undefined} className={styles.title}>
        {title}
      </Heading>
      {description ? <div className={styles.description}>{description}</div> : null}
      {actions ? <div className={styles.actions}>{actions}</div> : null}
    </div>
  );
}
