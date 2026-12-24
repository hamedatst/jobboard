import type { ReactNode } from 'react';

import { pageTitle } from '../../utils/pageTitle';
import { EmptyState } from './EmptyState';

interface PageMessageProps {
  /** Document title (the site name is appended). */
  documentTitle: string;
  icon: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
}

/**
 * A message that replaces a whole page (not found, access denied, failed to load): sets the
 * document title and shows the message as the page's level-one heading.
 */
export function PageMessage({ documentTitle, ...message }: PageMessageProps) {
  return (
    <>
      <title>{pageTitle(documentTitle)}</title>
      <EmptyState headingLevel="h1" {...message} />
    </>
  );
}
