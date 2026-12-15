import { useLayoutEffect } from 'react';

const APP_NAME = 'JobBoard';

/**
 * Sets a descriptive document title, e.g. "Page not found · JobBoard".
 *
 * A layout effect updates the title in the same commit as the page content, so the title is
 * never out of date while the new page is visible (and tests can read it right away).
 */
export function useDocumentTitle(pageTitle?: string): void {
  useLayoutEffect(() => {
    document.title = pageTitle ? `${pageTitle} · ${APP_NAME}` : APP_NAME;
  }, [pageTitle]);
}
