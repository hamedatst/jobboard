import type { AlertVariant } from './Alert';

const PATHS: Record<AlertVariant, string> = {
  // Exclamation mark in a circle.
  error: 'M12 7.5v5.25M12 16.5h.01M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z',
  // Check mark in a circle.
  success: 'm8.25 12.25 2.5 2.5 5-5.5M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z',
  // "i" in a circle.
  info: 'M12 11v5.25M12 7.75h.01M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z',
};

interface StatusIconProps {
  variant: AlertVariant;
  className?: string;
}

/** Decorative icon that reinforces the meaning of a message. */
export function StatusIcon({ variant, className }: StatusIconProps) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d={PATHS[variant]} />
    </svg>
  );
}
