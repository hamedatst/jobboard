import { useEffect } from 'react';

const APP_NAME = 'JobBoard';

/** Sets a descriptive document title, e.g. "Page not found · JobBoard". */
export function useDocumentTitle(pageTitle?: string): void {
  useEffect(() => {
    document.title = pageTitle ? `${pageTitle} · ${APP_NAME}` : APP_NAME;
  }, [pageTitle]);
}
