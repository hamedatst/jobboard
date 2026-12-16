import type { ReactNode } from "react";
import { Card } from "./Card";
import styles from "./EmptyState.module.css";

export interface EmptyStateProps {
  title: string;
  description: string;
  action?: ReactNode;
}

export function EmptyState({ title, description, action }: EmptyStateProps) {
  return (
    <Card>
      <div className={styles.body}>
        <h2 className={styles.title}>{title}</h2>
        <p className={styles.description}>{description}</p>
        {action && <div className={styles.actions}>{action}</div>}
      </div>
    </Card>
  );
}
