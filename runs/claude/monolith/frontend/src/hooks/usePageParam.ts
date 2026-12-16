import { useSearchParams } from 'react-router';
import { readPageNumber } from '../lib/pagination';

/** The current page of a paginated list, from the `page` URL parameter (1 by default). */
export function usePageParam(): number {
  const [params] = useSearchParams();
  return readPageNumber(params.get('page'));
}
