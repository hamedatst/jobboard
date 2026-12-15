import { Link, type LinkProps } from "react-router-dom";
import type { ButtonVariant } from "./Button";
import styles from "./Button.module.css";

export interface ButtonLinkProps extends LinkProps {
  variant?: ButtonVariant;
}

export function ButtonLink({
  variant = "primary",
  className = "",
  ...props
}: ButtonLinkProps) {
  const classes = [styles.button, styles[variant], className].filter(Boolean).join(" ");
  return <Link className={classes} {...props} />;
}
