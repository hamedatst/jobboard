import type { ComponentPropsWithRef, MouseEvent } from 'react';

import { buttonClassName, type ButtonStyleProps } from './buttonStyles';
import { Spinner } from './Spinner';

interface ButtonProps extends ComponentPropsWithRef<'button'>, ButtonStyleProps {
  /**
   * Shows a spinner and ignores activation while an action is running. The
   * button stays focusable (`aria-disabled` instead of `disabled`), so keyboard
   * focus is not lost during the action.
   */
  isLoading?: boolean;
}

function ignoreActivation(event: MouseEvent<HTMLButtonElement>) {
  event.preventDefault();
}

export function Button({
  variant,
  fullWidth,
  isLoading = false,
  className,
  children,
  type = 'button',
  onClick,
  ...buttonProps
}: ButtonProps) {
  return (
    <button
      type={type}
      className={buttonClassName({ variant, fullWidth }, className)}
      aria-disabled={isLoading || undefined}
      onClick={isLoading ? ignoreActivation : onClick}
      {...buttonProps}
    >
      {isLoading && <Spinner />}
      {children}
    </button>
  );
}
