import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

// Mirror index.html so document-level accessibility checks see the same language.
document.documentElement.lang = 'en';

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});
