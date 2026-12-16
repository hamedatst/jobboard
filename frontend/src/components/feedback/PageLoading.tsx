import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { LoadingState } from '../ui/LoadingState';

interface PageLoadingProps {
  /** The page being loaded, used as its (visually hidden) `h1` and document title. */
  title: string;
  /** The visible, announced progress message, e.g. "Loading job…". */
  label: string;
}

/**
 * Loading state of a whole page. The page keeps an `h1` and a matching title while its content
 * is loading, so the outline and the browser tab never show the previous page.
 */
export function PageLoading({ title, label }: PageLoadingProps) {
  useDocumentTitle(title);
  return (
    <>
      <h1 className="visually-hidden">{title}</h1>
      <LoadingState label={label} />
    </>
  );
}
