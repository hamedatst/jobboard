import { useEffect } from "react";

const SITE_NAME = "JobBoard";

export function usePageTitle(pageTitle: string): void {
  useEffect(() => {
    document.title = pageTitle ? `${pageTitle} — ${SITE_NAME}` : `${SITE_NAME} — Recruitment Platform`;
  }, [pageTitle]);
}
