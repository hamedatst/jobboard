import type { HTMLAttributes } from "react";
import styles from "./Card.module.css";

export type CardProps = HTMLAttributes<HTMLElement> & {
  as?: "section" | "article" | "div";
};

export function Card({ as = "section", className = "", children, ...props }: CardProps) {
  const Component = as;
  const classes = [styles.card, className].filter(Boolean).join(" ");
  return (
    <Component className={classes} {...props}>
      {children}
    </Component>
  );
}
