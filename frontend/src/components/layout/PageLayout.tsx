import type { ReactNode } from 'react';
import { Footer } from './Footer';
import { Header } from './Header';

interface PageLayoutProps {
  children: ReactNode;
}

export function PageLayout({ children }: PageLayoutProps) {
  return (
    <div className="app-shell">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>
      <Header />
      <main id="main-content" className="app-main" tabIndex={-1}>
        <div className="container">{children}</div>
      </main>
      <Footer />
    </div>
  );
}
