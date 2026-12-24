import '@testing-library/jest-dom/vitest';

import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

// Mirror index.html, which declares the page language.
document.documentElement.lang = 'en';

// jsdom does not implement scrolling; React Router's ScrollRestoration calls it.
window.scrollTo = () => undefined;

afterEach(() => {
  cleanup();
});
