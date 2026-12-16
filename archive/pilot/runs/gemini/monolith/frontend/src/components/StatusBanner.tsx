import type { ReactNode } from "react";
import { StatusGlyph, type StatusGlyphTone } from "./Icons";
import styles from "./StatusBanner.module.css";

export type BannerTone = "success" | "error" | "info" | "warning";

interface StatusBannerProps {
  tone: BannerTone;
  role?: "status" | "alert" | "note";
  children: ReactNode;
  action?: ReactNode;
  className?: string;
}

function mapToneToGlyph(tone: BannerTone): StatusGlyphTone {
  switch (tone) {
    case "success":
      return "healthy";
    case "error":
      return "error";
    case "warning":
      return "degraded";
    case "info":
      return "info";
  }
}

export function StatusBanner({
  tone,
  role,
  children,
  action,
  className,
}: StatusBannerProps) {
  const resolvedRole =
    role ?? (tone === "error" ? "alert" : tone === "warning" ? "note" : "status");
  const ariaLive = resolvedRole === "status" ? "polite" : undefined;

  return (
    <div
      className={`${styles.banner} ${styles[tone]} ${className ?? ""}`}
      role={resolvedRole}
      aria-live={ariaLive}
    >
      <div className={styles.row}>
        <StatusGlyph tone={mapToneToGlyph(tone)} className={styles.icon} />
        <div className={styles.content}>{children}</div>
      </div>
      {action && <div className={styles.action}>{action}</div>}
    </div>
  );
}
