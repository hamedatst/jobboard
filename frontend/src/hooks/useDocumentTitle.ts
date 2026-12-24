import { useLayoutEffect } from 'react';

export const APP_NAME = 'JobBoard';

export function formatDocumentTitle(pageTitle?: string): string {
  return pageTitle ? `${pageTitle} · ${APP_NAME}` : APP_NAME;
}

/**
 * Sets a descriptive browser tab title for the current page. A layout effect
 * changes the title in the same commit as the page content, so the title
 * never describes the previous page while the new one is shown.
 */
export function useDocumentTitle(pageTitle?: string): void {
  useLayoutEffect(() => {
    document.title = formatDocumentTitle(pageTitle);
  }, [pageTitle]);
}
