import type { ReactNode } from "react";
import styles from "./Alert.module.css";

export type AlertVariant = "info" | "success" | "warning" | "error";

export interface AlertProps {
  variant: AlertVariant;
  title?: string;
  children: ReactNode;
}

export function Alert({ variant, title, children }: AlertProps) {
  const role = variant === "error" || variant === "warning" ? "alert" : "status";
  return (
    <div role={role} className={`${styles.alert} ${styles[variant]}`}>
      {title && <p className={styles.title}>{title}</p>}
      <div>{children}</div>
    </div>
  );
}
