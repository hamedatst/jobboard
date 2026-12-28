import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';

import type { ResourceState } from '../../hooks/useApiResource';
import type { Page } from '../../types/page';
import { PagedListSection } from './PagedListSection';

interface Item {
  id: number;
  title: string;
}

function pageOf(titles: string[], total = titles.length): Page<Item> {
  return {
    items: titles.map((title, index) => ({ id: index + 1, title })),
    page: 1,
    pageSize: 10,
    total,
  };
}

function renderSection(state: ResourceState<Page<Item>>) {
  const onRetry = vi.fn();
  render(
    <MemoryRouter>
      <PagedListSection
        title="Latest jobs"
        focusKey="1"
        state={state}
        onRetry={onRetry}
        noun={{ singular: 'job', plural: 'jobs' }}
        requestedPage={1}
        pathForPage={(page) => `/jobs?page=${String(page)}`}
        paginationLabel="Search results pages"
        layout="grid"
        renderItem={(item) => <h3>{item.title}</h3>}
        empty={<p>No jobs have been published yet</p>}
      />
    </MemoryRouter>,
  );
  return { onRetry, section: screen.getByRole('region', { name: 'Latest jobs' }) };
}

/** The placeholder cards, which are hidden from assistive technology. */
function placeholders() {
  return document.querySelectorAll('[aria-hidden="true"] li');
}

describe('PagedListSection', () => {
  it('shows placeholder cards on the first load and announces the loading', () => {
    const { section } = renderSection({ status: 'loading', previousData: undefined });

    expect(within(section).getByRole('status')).toHaveTextContent('Loading jobs…');
    expect(placeholders()).toHaveLength(3);
    expect(within(section).queryAllByRole('listitem')).toHaveLength(0);
  });

  it('keeps the previous page visible, marked busy, while another page loads', () => {
    const { section } = renderSection({
      status: 'loading',
      previousData: pageOf(['Platform Engineer']),
    });

    const list = within(section).getByRole('list');
    expect(within(list).getByRole('heading', { name: 'Platform Engineer' })).toBeInTheDocument();
    expect(list.parentElement).toHaveAttribute('aria-busy', 'true');
    expect(placeholders()).toHaveLength(0);
  });

  it('lists the items of the page with a summary', () => {
    const { section } = renderSection({
      status: 'success',
      data: pageOf(['Platform Engineer', 'Office Manager']),
    });

    expect(within(section).getByRole('status')).toHaveTextContent('Showing 1–2 of 2 jobs.');
    expect(
      within(section)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual(['Platform Engineer', 'Office Manager']);
    expect(within(section).getByRole('list').parentElement).not.toHaveAttribute('aria-busy');
  });

  it('shows the empty state when there are no records', () => {
    const { section } = renderSection({ status: 'success', data: pageOf([]) });

    expect(within(section).getByText('No jobs have been published yet')).toBeInTheDocument();
    expect(within(section).getByRole('status')).toHaveTextContent('No jobs found.');
  });

  it('explains a failure and offers to try again', async () => {
    const { onRetry, section } = renderSection({
      status: 'error',
      error: new Error('connection refused'),
    });

    const alert = within(section).getByRole('alert');
    expect(alert).toHaveTextContent('Something went wrong. Please try again.');
    expect(alert).not.toHaveTextContent('connection refused');
    await userEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(placeholders()).toHaveLength(0);
  });
});
