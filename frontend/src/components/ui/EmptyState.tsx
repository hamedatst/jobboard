import type { ReactNode } from "react";

import { Card } from "./Card";
import styles from "./EmptyState.module.css";

interface EmptyStateProps {
  title: string;
  description: string;
  headingLevel?: "h2" | "h3";
  action?: ReactNode;
}

export function EmptyState({
  title,
  description,
  headingLevel: Heading = "h2",
  action,
}: EmptyStateProps) {
  return (
    <Card className={styles.card}>
      <span className={styles.iconWrap} aria-hidden="true">
        <svg className={styles.icon} viewBox="0 0 20 20" fill="currentColor">
          <path
            fillRule="evenodd"
            d="M4 4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4Zm3 3a1 1 0 0 0 0 2h6a1 1 0 1 0 0-2H7Zm0 4a1 1 0 1 0 0 2h4a1 1 0 1 0 0-2H7Z"
            clipRule="evenodd"
          />
        </svg>
      </span>
      <Heading className={styles.title}>{title}</Heading>
      <p className={styles.description}>{description}</p>
      {action && <div className={styles.action}>{action}</div>}
    </Card>
  );
}
