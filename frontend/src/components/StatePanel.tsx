import type { ReactNode } from "react";
import { EmptyInboxIcon, StatusGlyph } from "./Icons";
import styles from "./StatePanel.module.css";

export type StatePanelTone = "loading" | "empty" | "error";

interface StatePanelProps {
  tone: StatePanelTone;
  title?: string;
  children: ReactNode;
  action?: ReactNode;
  role?: "status" | "alert" | "none";
}

export function StatePanel({
  tone,
  title,
  children,
  action,
  role,
}: StatePanelProps) {
  const resolvedRole =
    role === "none" ? undefined : (role ?? (tone === "error" ? "alert" : "status"));
  const ariaLive = resolvedRole === "status" ? "polite" : undefined;

  return (
    <section
      className={`${styles.panel} ${styles[tone]}`}
      role={resolvedRole}
      aria-live={ariaLive}
      aria-busy={tone === "loading" ? true : undefined}
    >
      <div className={styles.row}>
        <span
          className={`${styles.iconBadge} ${
            tone === "loading" ? styles.iconBadgeSpinning : ""
          }`}
          aria-hidden="true"
        >
          {tone === "loading" && <StatusGlyph tone="loading" />}
          {tone === "empty" && <EmptyInboxIcon />}
          {tone === "error" && <StatusGlyph tone="error" />}
        </span>

        <div className={styles.body}>
          {title && <h1 className={styles.title}>{title}</h1>}
          <div className={styles.message}>{children}</div>
        </div>
      </div>

      {action && <div className={styles.action}>{action}</div>}
    </section>
  );
}
