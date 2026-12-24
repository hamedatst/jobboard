import '@testing-library/jest-dom/vitest';

import { cleanup } from '@testing-library/react';
import { afterEach, beforeEach } from 'vitest';

import { installFakeBackend } from './fakeBackend';

// Mirror index.html, which declares the page language.
document.documentElement.lang = 'en';

// jsdom does not implement scrolling; React Router's ScrollRestoration calls it.
window.scrollTo = () => undefined;

// jsdom has no canvas: getContext() logs "not implemented" and returns null.
// axe-core probes it to detect icon fonts; return null without the noise.
HTMLCanvasElement.prototype.getContext = () => null;

// Pages call the API (e.g. the home page checks the service health). Answer
// with a healthy in-memory backend unless a test installs its own.
beforeEach(() => {
  installFakeBackend();
});

afterEach(() => {
  cleanup();
  // The session is persisted in localStorage; start every test logged out.
  window.localStorage.clear();
});
