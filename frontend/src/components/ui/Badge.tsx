export type BadgeVariant = 'success' | 'warning' | 'error' | 'neutral';

interface BadgeProps {
  variant: BadgeVariant;
  label: string;
}

const SYMBOLS: Record<BadgeVariant, string> = {
  success: '✓',
  warning: '!',
  error: '✕',
  neutral: '•',
};

export function Badge({ variant, label }: BadgeProps) {
  return (
    <span className={`badge badge--${variant}`}>
      <span aria-hidden="true">{SYMBOLS[variant]}</span>
      <span>{label}</span>
    </span>
  );
}
