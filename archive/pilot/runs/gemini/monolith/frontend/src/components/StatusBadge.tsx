import { StatusGlyph, type StatusGlyphTone } from "./Icons";
import styles from "./StatusBadge.module.css";

export type StatusTone = StatusGlyphTone;

interface StatusBadgeProps {
  tone: StatusTone;
  label: string;
}

export function StatusBadge({ tone, label }: StatusBadgeProps) {
  return (
    <span className={`${styles.badge} ${styles[tone]}`}>
      <StatusGlyph tone={tone} className={styles.icon} />
      <span>{label}</span>
    </span>
  );
}
