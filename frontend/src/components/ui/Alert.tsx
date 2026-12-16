import type { ReactNode } from 'react';

export type AlertVariant = 'error' | 'warning' | 'info' | 'success';

interface AlertProps {
  variant: AlertVariant;
  title?: string;
  children: ReactNode;
}

const ICONS: Record<AlertVariant, string> = {
  error: '✕',
  warning: '!',
  info: 'i',
  success: '✓',
};

export function Alert({ variant, title, children }: AlertProps) {
  const role = variant === 'error' || variant === 'warning' ? 'alert' : 'status';
  return (
    <div className={`alert alert--${variant}`} role={role}>
      <span aria-hidden="true" style={{ fontWeight: 700, flexShrink: 0 }}>
        {ICONS[variant]}
      </span>
      <div>
        {title ? <strong style={{ display: 'block', marginBottom: '0.25rem' }}>{title}</strong> : null}
        <div>{children}</div>
      </div>
    </div>
  );
}
