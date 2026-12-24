import '@testing-library/jest-dom/vitest';

import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

// DOM-specific setup is skipped for test files that opt into the Node environment.
if (typeof document !== 'undefined') {
  // Mirrors index.html so document-level accessibility checks see the real page language.
  document.documentElement.lang = 'en';
  // jsdom does not implement scrolling; React Router's ScrollRestoration calls it.
  window.scrollTo = () => undefined;

  afterEach(() => {
    cleanup();
    localStorage.clear();
  });
}
