import type { ReactNode } from 'react';
import { NavLink } from 'react-router';
import { classNames } from '../../lib/classNames';
import styles from './HeaderNav.module.css';

interface HeaderNavProps {
  /** Accessible name of the navigation landmark, e.g. "Main". */
  label: string;
  /** `start` sits next to the brand; `end` at the far side of the header. */
  placement: 'start' | 'end';
  children: ReactNode;
}

/** A group of header links that wraps onto further rows on narrow screens. */
export function HeaderNav({ label, placement, children }: HeaderNavProps) {
  return (
    <nav
      aria-label={label}
      className={classNames(styles.nav, placement === 'start' && styles.start)}
    >
      {children}
    </nav>
  );
}

interface HeaderNavLinkProps {
  to: string;
  /** Decorative icon before the label. */
  icon?: ReactNode;
  /** Match only this exact path, not the pages below it. */
  end?: boolean;
  children: string;
}

/** A header link; the current page is marked by colour and an underline (`aria-current`). */
export function HeaderNavLink({ to, icon, end, children }: HeaderNavLinkProps) {
  return (
    <NavLink
      to={to}
      end={end}
      className={({ isActive }) => classNames(styles.link, isActive && styles.active)}
    >
      {icon ? <span className={styles.linkIcon}>{icon}</span> : null}
      {children}
    </NavLink>
  );
}
