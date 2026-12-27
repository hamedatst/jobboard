import { useEffect } from "react";

const APP_TITLE = "JobBoard";

export function usePageTitle(title?: string): void {
  useEffect(() => {
    document.title = title ? `${title} — ${APP_TITLE}` : `${APP_TITLE} — Recruitment Platform`;
  }, [title]);
}
