import type { ReactNode } from "react";
import styles from "./PageHeader.module.css";

export interface PageHeaderProps {
  title: string;
  subtitle?: ReactNode;
  trailing?: ReactNode;
  headingId?: string;
}

export function PageHeader({ title, subtitle, trailing, headingId }: PageHeaderProps) {
  return (
    <div className={styles.header}>
      <div className={styles.headingGroup}>
        <h1 id={headingId} className={styles.title}>
          {title}
        </h1>
        {subtitle && <p className={styles.subtitle}>{subtitle}</p>}
      </div>
      {trailing && <div className={styles.trailing}>{trailing}</div>}
    </div>
  );
}
