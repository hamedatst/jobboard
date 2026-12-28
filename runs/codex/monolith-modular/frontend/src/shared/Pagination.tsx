import { Link } from 'react-router-dom';

interface Props {
  page: number;
  size: number;
  total: number;
  query: URLSearchParams;
  label: string;
}

export function Pagination({ page, size, total, query, label }: Props) {
  const pages = Math.ceil(total / size);
  function pageLink(n: number) {
    const params = new URLSearchParams(query);
    params.set('page', String(n));
    return '?' + params.toString();
  }
  if (page <= 1 && pages <= 1) return null;
  return <nav className="pagination" aria-label={label}>
      {page > 1 && <Link to={pageLink(Math.min(page - 1, pages || 1))}>Previous</Link>}
      <span>Page {page}{pages > 0 && ' of ' + pages}</span>
      {page < pages && <Link to={pageLink(page + 1)}>Next</Link>}
    </nav>;
}
