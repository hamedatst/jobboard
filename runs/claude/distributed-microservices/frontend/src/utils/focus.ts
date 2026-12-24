/** Id of the page's `<main>` landmark (rendered by `AppLayout`). */
export const MAIN_CONTENT_ID = 'main-content';

/**
 * Moves keyboard focus to the main landmark. Use it when the focused control is about to be
 * replaced (for example a "Try again" button by a loading indicator), so focus is not lost.
 */
export function focusMainContent(): void {
  document.getElementById(MAIN_CONTENT_ID)?.focus();
}
