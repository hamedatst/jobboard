import { useEffect } from "react";

const APP_TITLE_BASE = "JobBoard — Recruitment Platform";

/**
 * Synchronizes document.title for the active route so browser history and
 * screen-reader window announcements reflect the current page.
 */
export function useDocumentTitle(pageTitle?: string): void {
  useEffect(() => {
    document.title = pageTitle ? `${pageTitle} | JobBoard` : APP_TITLE_BASE;
  }, [pageTitle]);
}
