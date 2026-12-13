import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import styles from "./AppShell.module.css";

interface AppShellProps {
  children: ReactNode;
}

export function AppShell({ children }: AppShellProps) {
  return (
    <div className={styles.shell}>
      <a className="skip-link" href="#main-content">
        Skip to main content
      </a>

      <header className={styles.header}>
        <div className={styles.headerInner}>
          <Link className={styles.brandLink} to="/">
            <span className={styles.brandMark} aria-hidden="true">
              <svg width="18" height="18" viewBox="0 0 20 20" fill="none" focusable="false">
                <path
                  d="M6.5 5.5V4.25C6.5 3.56 7.06 3 7.75 3H12.25C12.94 3 13.5 3.56 13.5 4.25V5.5"
                  stroke="currentColor"
                  strokeWidth="1.75"
                  strokeLinecap="round"
                />
                <rect
                  x="2.75"
                  y="5.5"
                  width="14.5"
                  height="11.25"
                  rx="2"
                  stroke="currentColor"
                  strokeWidth="1.75"
                />
                <path d="M2.75 10H17.25" stroke="currentColor" strokeWidth="1.5" />
              </svg>
            </span>
            <span>JobBoard</span>
          </Link>

          <span className={styles.contextLabel}>Recruitment Platform</span>
        </div>
      </header>

      <main id="main-content" className={styles.main} tabIndex={-1}>
        {children}
      </main>

      <footer className={styles.footer}>
        <div className={styles.footerInner}>
          <span>JobBoard</span>
          <span>Layered Monolithic Architecture</span>
        </div>
      </footer>
    </div>
  );
}
