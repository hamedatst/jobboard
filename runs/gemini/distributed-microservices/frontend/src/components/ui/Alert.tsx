import type { ReactNode } from 'react';
import {
  AlertTriangleIcon,
  CheckCircleIcon,
  InfoCircleIcon,
  XCircleIcon,
} from './Icons';

export type AlertVariant = 'error' | 'warning' | 'info' | 'success';

interface AlertProps {
  variant: AlertVariant;
  title?: string;
  children: ReactNode;
}

function renderAlertIcon(variant: AlertVariant) {
  if (variant === 'success') {
    return <CheckCircleIcon size={18} />;
  }
  if (variant === 'warning') {
    return <AlertTriangleIcon size={18} />;
  }
  if (variant === 'error') {
    return <XCircleIcon size={18} />;
  }
  return <InfoCircleIcon size={18} />;
}

export function Alert({ variant, title, children }: AlertProps) {
  const role = variant === 'error' || variant === 'warning' ? 'alert' : 'status';
  return (
    <div className={`alert alert--${variant}`} role={role}>
      <span className="alert__icon">{renderAlertIcon(variant)}</span>
      <div className="alert__content">
        {title ? <strong className="alert__title">{title}</strong> : null}
        <div>{children}</div>
      </div>
    </div>
  );
}
