import { Link, type LinkProps } from 'react-router';

import { buttonClassName, type ButtonStyleProps } from './buttonStyles';

type ButtonLinkProps = LinkProps & ButtonStyleProps;

/** A navigation link styled as a button. */
export function ButtonLink({ variant, fullWidth, className, ...linkProps }: ButtonLinkProps) {
  return <Link className={buttonClassName({ variant, fullWidth }, className)} {...linkProps} />;
}
