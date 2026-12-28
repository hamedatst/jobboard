import { act, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { expectNoAccessibilityViolations } from '../../test/axe';
import { installFakeBackend, type FakeBackend } from '../../test/fakeBackend';
import { renderRoute } from '../../test/renderRoute';

function setUp(path = '/jobs', seed: (backend: FakeBackend) => void = () => undefined) {
  const backend = installFakeBackend();
  seed(backend);
  return { backend, ...renderRoute(path) };
}

/** Three published jobs and a closed one, created oldest first. */
function seedCatalogue(backend: FakeBackend) {
  const employer = backend.addAccount({ email: 'hiring@example.com', role: 'Employer' });
  backend.addJob(employer, {
    title: 'Python Developer',
    companyName: 'Snake Systems',
    location: 'Berlin, Germany',
    workMode: 'Remote',
    description: 'Write Python services.\nShip them every week to our customers worldwide.',
  });
  backend.addJob(employer, {
    title: 'Product Designer',
    companyName: 'Pixel Works',
    location: 'Munich, Germany',
    workMode: 'On-site',
    employmentType: 'Part-time',
  });
  backend.addJob(employer, { title: 'Closed Opening', status: 'Closed' });
  backend.addJob(employer, {
    title: 'Data Intern',
    companyName: 'Pythonic Analytics',
    location: 'Rome, Italy',
    workMode: 'Remote',
    employmentType: 'Internship',
  });
}

function seedMany(count: number) {
  return (backend: FakeBackend) => {
    const employer = backend.addAccount({ email: 'hiring@example.com', role: 'Employer' });
    for (let number = 1; number <= count; number += 1) {
      backend.addJob(employer, { title: `Opening ${String(number).padStart(2, '0')}` });
    }
  };
}

function results() {
  return screen.getByRole('region', { name: /latest jobs|search results/i });
}

async function jobTitles() {
  await waitFor(() => {
    expect(within(results()).queryByText(/loading jobs/i)).not.toBeInTheDocument();
  });
  return within(results())
    .queryAllByRole('heading', { level: 3 })
    .map((heading) => heading.textContent);
}

function lastSearch(backend: FakeBackend) {
  const request = backend.requestsTo('GET /api/jobs').at(-1);
  return Object.fromEntries(request?.query ?? []);
}

describe('JobSearchPage', () => {
  it('lists published jobs newest first with a result summary', async () => {
    setUp('/jobs', seedCatalogue);

    expect(screen.getByRole('heading', { level: 1, name: 'Find jobs' })).toBeInTheDocument();
    expect(document.title).toBe('Find jobs · JobBoard');
    expect(await jobTitles()).toEqual(['Data Intern', 'Product Designer', 'Python Developer']);
    expect(within(results()).getByRole('status')).toHaveTextContent('Showing 1–3 of 3 jobs.');
    expect(screen.queryByText('Closed Opening')).not.toBeInTheDocument();
    // Everything fits on one page: no pagination.
    expect(screen.queryByRole('navigation', { name: /pages/i })).not.toBeInTheDocument();

    await expectNoAccessibilityViolations();
  });

  it('summarizes each job and links to its details', async () => {
    setUp('/jobs', seedCatalogue);
    await jobTitles();

    const card = screen.getByRole('article', { name: 'Python Developer' });
    expect(within(card).getByRole('link', { name: 'Python Developer' })).toHaveAttribute(
      'href',
      '/jobs/1',
    );
    expect(card).toHaveTextContent('Snake Systems');
    expect(card).toHaveTextContent('Location: Berlin, Germany');
    expect(card).toHaveTextContent('Work mode: Remote');
    expect(card).toHaveTextContent('Employment type: Full-time');
    expect(card).toHaveTextContent('Write Python services. Ship them every week');
    expect(within(card).getByText('Dec 1, 2026')).toHaveAttribute(
      'datetime',
      '2026-12-01T09:00:00Z',
    );
  });

  it('searches by keywords and filters, keeping the search in the URL', async () => {
    const { backend, router, user } = setUp('/jobs', seedCatalogue);
    await jobTitles();

    await user.type(screen.getByRole('searchbox', { name: 'Keywords' }), '  PYTHON ');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Work mode' }), 'Remote');
    await user.click(screen.getByRole('button', { name: 'Search jobs' }));

    expect(router.state.location.search).toBe('?q=PYTHON&work_mode=Remote');
    expect(lastSearch(backend)).toEqual({
      q: 'PYTHON',
      work_mode: 'Remote',
      page: '1',
      page_size: '10',
    });
    expect(await jobTitles()).toEqual(['Data Intern', 'Python Developer']);
    expect(screen.getByRole('heading', { level: 2, name: 'Search results' })).toHaveFocus();
    expect(within(results()).getByRole('status')).toHaveTextContent('Showing 1–2 of 2 jobs.');
  });

  it('filters by location and employment type', async () => {
    const { user } = setUp('/jobs', seedCatalogue);
    await jobTitles();

    await user.type(screen.getByRole('searchbox', { name: 'Location' }), 'germany');
    await user.selectOptions(
      screen.getByRole('combobox', { name: 'Employment type' }),
      'Part-time',
    );
    await user.click(screen.getByRole('button', { name: 'Search jobs' }));

    expect(await jobTitles()).toEqual(['Product Designer']);
  });

  it('restores a search from the URL into the form', async () => {
    setUp('/jobs?q=design&location=Munich&employment_type=Part-time', seedCatalogue);

    expect(await jobTitles()).toEqual(['Product Designer']);
    expect(screen.getByRole('searchbox', { name: 'Keywords' })).toHaveValue('design');
    expect(screen.getByRole('searchbox', { name: 'Location' })).toHaveValue('Munich');
    expect(screen.getByRole('combobox', { name: 'Work mode' })).toHaveValue('');
    expect(screen.getByRole('combobox', { name: 'Employment type' })).toHaveValue('Part-time');
  });

  it('replaces invalid URL parameters with their defaults', async () => {
    const { backend, router } = setUp(
      '/jobs?work_mode=office&page=abc&q=%20&extra=1',
      seedCatalogue,
    );

    expect(await jobTitles()).toHaveLength(3);
    expect(router.state.location.search).toBe('');
    expect(backend.requestsTo('GET /api/jobs').every(({ query }) => !query.has('work_mode'))).toBe(
      true,
    );
  });

  it('follows the browser history between searches', async () => {
    const { router, user } = setUp('/jobs', seedCatalogue);
    await jobTitles();
    await user.type(screen.getByRole('searchbox', { name: 'Keywords' }), 'designer');
    await user.click(screen.getByRole('button', { name: 'Search jobs' }));
    expect(await jobTitles()).toEqual(['Product Designer']);

    await act(() => router.navigate(-1));

    expect(screen.getByRole('searchbox', { name: 'Keywords' })).toHaveValue('');
    expect(await jobTitles()).toHaveLength(3);
  });

  it('paginates ten jobs per page with numbered page links', async () => {
    const { backend, router, user } = setUp('/jobs', seedMany(25));

    const firstPage = await jobTitles();
    expect(firstPage).toHaveLength(10);
    expect(firstPage[0]).toBe('Opening 25');
    const pages = screen.getByRole('navigation', { name: 'Search results pages' });
    expect(within(pages).getByRole('link', { name: 'Page 1' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(within(pages).getByRole('link', { name: 'Page 3' })).toHaveAttribute(
      'href',
      '/jobs?page=3',
    );
    expect(within(pages).queryByRole('link', { name: 'Previous page' })).not.toBeInTheDocument();

    await user.click(within(pages).getByRole('link', { name: 'Next page' }));

    expect(router.state.location.search).toBe('?page=2');
    expect(lastSearch(backend)).toMatchObject({ page: '2', page_size: '10' });
    const secondPage = await jobTitles();
    expect(secondPage[0]).toBe('Opening 15');
    expect(secondPage.some((title) => firstPage.includes(title))).toBe(false);
    expect(within(results()).getByRole('status')).toHaveTextContent('Showing 11–20 of 25 jobs.');
    expect(screen.getByRole('heading', { level: 2, name: 'Latest jobs' })).toHaveFocus();
    expect(screen.getByRole('link', { name: 'Page 2' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Previous page' })).toHaveAttribute('href', '/jobs');

    await user.click(screen.getByRole('link', { name: 'Page 3' }));
    expect(await jobTitles()).toHaveLength(5);
    expect(screen.queryByRole('link', { name: 'Next page' })).not.toBeInTheDocument();
  });

  it('keeps the filters when changing pages', async () => {
    const { backend, user } = setUp('/jobs?q=opening&location=berlin', seedMany(12));
    await jobTitles();

    await user.click(screen.getByRole('link', { name: 'Page 2' }));

    expect(lastSearch(backend)).toMatchObject({ q: 'opening', location: 'berlin', page: '2' });
    expect(await jobTitles()).toEqual(['Opening 02', 'Opening 01']);
  });

  it('explains an empty search and offers to clear it', async () => {
    const { router, user } = setUp('/jobs?q=astronaut', seedCatalogue);

    expect(await jobTitles()).toEqual(['No jobs match your search']);
    expect(within(results()).getByRole('status')).toHaveTextContent('No jobs found.');

    await user.click(screen.getByRole('link', { name: 'Clear search and filters' }));

    expect(router.state.location.search).toBe('');
    expect(await jobTitles()).toHaveLength(3);
  });

  it('explains that no jobs have been published yet', async () => {
    setUp('/jobs');

    expect(await jobTitles()).toEqual(['No jobs have been published yet']);
  });

  it('offers the last page when the page number is too high', async () => {
    const { user } = setUp('/jobs?page=9', seedMany(12));

    expect(await jobTitles()).toEqual(['This page is empty']);
    expect(within(results()).getByRole('status')).toHaveTextContent(
      'No jobs on page 9; 12 jobs in total.',
    );

    await user.click(screen.getByRole('link', { name: 'Go to page 2' }));

    expect(await jobTitles()).toHaveLength(2);
  });

  it('shows an error with a retry when the jobs cannot be loaded', async () => {
    const { backend, user } = setUp('/jobs', seedCatalogue);
    backend.setDatabaseAvailable(false);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'JobBoard is temporarily unavailable. Please try again in a moment.',
    );

    backend.setDatabaseAvailable(true);
    await user.click(screen.getByRole('button', { name: 'Try again' }));

    expect(await jobTitles()).toHaveLength(3);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('is reachable from the main navigation and the home page', async () => {
    const { router, user } = setUp('/', seedCatalogue);

    await user.click(within(screen.getByRole('main')).getByRole('link', { name: 'Browse jobs' }));
    expect(router.state.location.pathname).toBe('/jobs');

    const mainNav = screen.getByRole('navigation', { name: 'Main' });
    expect(within(mainNav).getByRole('link', { name: 'Find jobs' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });
});
