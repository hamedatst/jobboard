import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';

import { Pagination } from './Pagination';

function renderPagination(page: number, pageCount: number) {
  return render(
    <MemoryRouter>
      <Pagination
        label="Results pages"
        page={page}
        pageCount={pageCount}
        linkTo={(target) => `/jobs?page=${target}`}
      />
    </MemoryRouter>,
  );
}

describe('Pagination', () => {
  it('renders nothing for a single page', () => {
    renderPagination(1, 1);

    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
  });

  it('links to nearby pages and marks the current one', () => {
    renderPagination(5, 10);
    const nav = screen.getByRole('navigation', { name: 'Results pages' });

    expect(within(nav).getByRole('link', { name: 'Previous page' })).toHaveAttribute(
      'href',
      '/jobs?page=4',
    );
    expect(within(nav).getByRole('link', { name: 'Next page' })).toHaveAttribute(
      'href',
      '/jobs?page=6',
    );
    expect(
      within(nav)
        .getAllByRole('link', { name: /^Page \d+$/ })
        .map((link) => link.textContent),
    ).toEqual(['1', '4', '5', '6', '10']);
    expect(within(nav).getByRole('link', { name: 'Page 5' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(within(nav).getByText('Page 5 of 10')).toBeInTheDocument();
  });

  it('offers no previous link on the first page and no next link on the last', () => {
    const { unmount } = renderPagination(1, 3);
    expect(screen.queryByRole('link', { name: 'Previous page' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Next page' })).toBeInTheDocument();
    unmount();

    renderPagination(3, 3);
    expect(screen.getByRole('link', { name: 'Previous page' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Next page' })).not.toBeInTheDocument();
  });
});
