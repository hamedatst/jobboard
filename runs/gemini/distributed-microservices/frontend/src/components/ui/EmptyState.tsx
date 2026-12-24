import type { ReactNode } from 'react';
import { Card } from './Card';

interface EmptyStateProps {
  title: string;
  description: string;
  headingLevel?: 'h1' | 'h2';
  action?: ReactNode;
}

export function EmptyState({
  title,
  description,
  headingLevel = 'h2',
  action,
}: EmptyStateProps) {
  return (
    <Card>
      <div className="empty-state">
        {headingLevel === 'h1' ? (
          <h1 className="section-title">{title}</h1>
        ) : (
          <h2 className="section-title">{title}</h2>
        )}
        <p className="empty-state__desc">{description}</p>
        {action ? <div className="empty-state__action">{action}</div> : null}
      </div>
    </Card>
  );
}
