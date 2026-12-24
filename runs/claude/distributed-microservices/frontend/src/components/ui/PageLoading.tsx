import { pageTitle } from '../../utils/pageTitle';
import { LoadingIndicator } from './LoadingIndicator';

interface PageLoadingProps {
  /** Document title while the page loads (the site name is appended). */
  documentTitle: string;
  label: string;
}

/** Loading state of a whole page, which also names the page in the document title. */
export function PageLoading({ documentTitle, label }: PageLoadingProps) {
  return (
    <>
      <title>{pageTitle(documentTitle)}</title>
      <LoadingIndicator label={label} />
    </>
  );
}
