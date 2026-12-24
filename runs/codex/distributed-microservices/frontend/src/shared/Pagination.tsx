import { Link } from 'react-router-dom'

export type PageInfo = { total: number; page: number; page_size: number }
export type Page<T> = PageInfo & { items: T[] }

export function Pagination({
  data,
  params,
  label = 'Job results pages',
}: {
  data: PageInfo
  params: URLSearchParams
  label?: string
}) {
  const pages = Math.max(1, Math.ceil(data.total / data.page_size))
  if (pages === 1 && data.page === 1) return null
  function url(page: number) {
    const next = new URLSearchParams(params)
    next.set('page', String(page))
    return `?${next}`
  }
  return (
    <nav className="pagination" aria-label={label}>
      {data.page > 1 && <Link to={url(Math.min(pages, data.page - 1))}>Previous page</Link>}
      <span>
        {data.page > pages
          ? `Page ${data.page} is outside these results.`
          : `Page ${data.page} of ${pages}`}
      </span>
      {data.page < pages && <Link to={url(data.page + 1)}>Next page</Link>}
    </nav>
  )
}
