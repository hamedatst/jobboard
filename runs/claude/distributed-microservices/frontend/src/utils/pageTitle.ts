export const APP_NAME = 'JobBoard';

/** Builds the document title for a page; the home page uses the product tagline. */
export function pageTitle(page?: string): string {
  return page ? `${page} · ${APP_NAME}` : `${APP_NAME} — Recruitment platform`;
}
