import { PlatformStatusBar } from './PlatformStatusBar';

export function Footer() {
  return (
    <footer className="site-footer">
      <div className="container site-footer__stack">
        <PlatformStatusBar />
        <div className="site-footer__inner">
          <span>JobBoard — Recruitment Platform</span>
          <span>Connected via API Gateway</span>
        </div>
      </div>
    </footer>
  );
}
