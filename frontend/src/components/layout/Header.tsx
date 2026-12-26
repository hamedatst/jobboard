import { NavLink } from "react-router-dom";

import styles from "./Header.module.css";

export function Header() {
  return (
    <header className={styles.header}>
      <div className={styles.inner}>
        <NavLink to="/" className={styles.brand} aria-label="JobBoard home">
          <span className={styles.brandMark} aria-hidden="true">
            JB
          </span>
          <span>JobBoard</span>
        </NavLink>

        <nav aria-label="Primary navigation">
          <ul className={styles.navList}>
            <li>
              <NavLink
                to="/"
                end
                className={({ isActive }) =>
                  isActive ? `${styles.navLink} ${styles.navLinkActive}` : styles.navLink
                }
              >
                Overview
              </NavLink>
            </li>
          </ul>
        </nav>
      </div>
    </header>
  );
}
