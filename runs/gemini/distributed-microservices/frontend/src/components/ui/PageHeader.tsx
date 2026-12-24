import type { ReactNode } from 'react';

interface PageHeaderProps {
  headingId: string;
  title: string;
  subtitle?: string;
  actions?: ReactNode;
}

export function PageHeader({ headingId, title, subtitle, actions }: PageHeaderProps) {
  return (
    <section className="hero hero--row" aria-labelledby={headingId}>
      <div className="hero__copy">
        <h1 id={headingId} className="hero__title">
          {title}
        </h1>
        {subtitle ? <p className="hero__subtitle">{subtitle}</p> : null}
      </div>
      {actions ? <div className="hero__actions">{actions}</div> : null}
    </section>
  );
}
