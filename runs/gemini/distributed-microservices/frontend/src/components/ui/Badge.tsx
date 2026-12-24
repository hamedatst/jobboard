import {
  AlertTriangleIcon,
  CheckCircleIcon,
  DotIcon,
  XCircleIcon,
} from './Icons';

export type BadgeVariant = 'success' | 'warning' | 'error' | 'neutral';

interface BadgeProps {
  variant: BadgeVariant;
  label: string;
}

function renderBadgeIcon(variant: BadgeVariant) {
  if (variant === 'success') {
    return <CheckCircleIcon size={14} />;
  }
  if (variant === 'warning') {
    return <AlertTriangleIcon size={14} />;
  }
  if (variant === 'error') {
    return <XCircleIcon size={14} />;
  }
  return <DotIcon size={10} />;
}

export function Badge({ variant, label }: BadgeProps) {
  return (
    <span className={`badge badge--${variant}`}>
      {renderBadgeIcon(variant)}
      <span>{label}</span>
    </span>
  );
}
