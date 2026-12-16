import { Link } from "react-router-dom";
import styles from "./BackLink.module.css";

interface BackLinkProps {
  to: string;
  label: string;
  state?: unknown;
}

export function BackLink({ to, label, state }: BackLinkProps) {
  return (
    <Link className={styles.backLink} to={to} state={state}>
      {label}
    </Link>
  );
}
