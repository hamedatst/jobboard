import type { ReactNode } from "react";

import styles from "./Card.module.css";

interface CardProps {
  children: ReactNode;
  className?: string;
  as?: "div" | "section" | "article";
  ariaLabelledBy?: string;
}

export function Card({
  children,
  className,
  as: Component = "div",
  ariaLabelledBy,
}: CardProps) {
  const classes = [styles.card, className].filter(Boolean).join(" ");

  return (
    <Component className={classes} aria-labelledby={ariaLabelledBy}>
      {children}
    </Component>
  );
}
