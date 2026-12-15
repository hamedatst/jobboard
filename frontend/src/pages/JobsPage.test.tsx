import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { expectNoAccessibilityViolations } from '../test/accessibility';
import { errorResponse } from '../test/auth';
import { mockFetch, mockFetchByPath, recordedRequest } from '../test/http';
import { jobPageResponse, jobPayload } from '../test/jobs';
import { renderRoute } from '../test/renderRoute';

const FIRST_PAGE = '/api/jobs?page=1&page_size=10';

function results() {
  return screen.getByRole('region', { name: 'Search results' });
}

describe('job listings page', () => {
  it('lists published jobs with their key facts', async () => {
    mockFetchByPath({
      [FIRST_PAGE]: [
        jobPageResponse([
          jobPayload({ id: 2, title: 'Data Analyst', company_name: 'Globex', work_mode: 'Remote' }),
          jobPayload({ id: 1 }),
        ]),
      ],
    });

    renderRoute('/jobs');

    expect(screen.getByRole('heading', { level: 1, name: 'Find jobs' })).toBeInTheDocument();
    expect(await screen.findByText('Showing 1–2 of 2 jobs')).toBeInTheDocument();
    const cards = within(results()).getAllByRole('article');
    expect(cards.map((card) => within(card).getByRole('link').textContent)).toEqual([
      'Data Analyst',
      'Backend Engineer',
    ]);
    expect(within(results()).getByRole('link', { name: 'Data Analyst' })).toHaveAttribute(
      'href',
      '/jobs/2',
    );
    expect(cards[0]).toHaveTextContent('Company: Globex');
    expect(cards[0]).toHaveTextContent('Work mode: Remote');
    expect(cards[1]).toHaveTextContent('Location: Ferrara, Italy');
    expect(cards[1]).toHaveTextContent('Employment type: Full-time');
    expect(document.title).toBe('Find jobs · JobBoard');
    await expectNoAccessibilityViolations();
  });

  it('searches with the entered text and filters, and keeps them in the URL', async () => {
    const fetchMock = mockFetchByPath({
      [FIRST_PAGE]: [jobPageResponse([jobPayload()])],
      '/api/jobs?q=acme&location=ferrara&work_mode=Hybrid&employment_type=Full-time&page=1&page_size=10':
        [jobPageResponse([jobPayload()])],
    });
    const user = userEvent.setup();
    const { router } = renderRoute('/jobs');
    await screen.findByText('Showing 1–1 of 1 job');

    await user.type(screen.getByRole('searchbox', { name: 'Job title or company' }), ' acme ');
    await user.type(screen.getByRole('searchbox', { name: 'Location' }), 'ferrara');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Work mode' }), 'Hybrid');
    await user.selectOptions(
      screen.getByRole('combobox', { name: 'Employment type' }),
      'Full-time',
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole('button', { name: 'Search jobs' }));

    await screen.findByRole('link', { name: 'Clear filters' });
    expect(router.state.location.search).toBe(
      '?q=acme&location=ferrara&work_mode=Hybrid&employment_type=Full-time',
    );
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('restores a search from the URL and clears it', async () => {
    mockFetchByPath({
      '/api/jobs?q=nothing&page=1&page_size=10': [jobPageResponse([])],
      [FIRST_PAGE]: [jobPageResponse([jobPayload()])],
    });
    const user = userEvent.setup();
    const { router } = renderRoute('/jobs?q=nothing');

    expect(await screen.findByRole('heading', { name: 'No jobs match your search' })).toBeVisible();
    expect(screen.getByRole('searchbox', { name: 'Job title or company' })).toHaveValue('nothing');
    expect(screen.getByRole('status')).toHaveTextContent('No jobs found');

    await user.click(within(results()).getByRole('link', { name: 'Clear filters' }));

    expect(await screen.findByText('Showing 1–1 of 1 job')).toBeInTheDocument();
    expect(router.state.location.search).toBe('');
    expect(screen.getByRole('searchbox', { name: 'Job title or company' })).toHaveValue('');
  });

  it('explains when no jobs have been published', async () => {
    mockFetch(jobPageResponse([]));

    renderRoute('/jobs');

    expect(
      await screen.findByRole('heading', { name: 'No jobs have been published yet' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Clear filters' })).not.toBeInTheDocument();
  });

  it('pages through results and moves focus to the results heading', async () => {
    const pageOne = Array.from({ length: 10 }, (_, index) =>
      jobPayload({ id: 30 - index, title: `Job ${String(30 - index)}` }),
    );
    mockFetchByPath({
      '/api/jobs?work_mode=Remote&page=1&page_size=10': [jobPageResponse(pageOne, { total: 12 })],
      '/api/jobs?work_mode=Remote&page=2&page_size=10': [
        jobPageResponse([jobPayload({ id: 20, title: 'Job 20' })], { page: 2, total: 12 }),
      ],
    });
    const user = userEvent.setup();
    const { router } = renderRoute('/jobs?work_mode=Remote');
    await screen.findByText('Showing 1–10 of 12 jobs');
    const pagination = screen.getByRole('navigation', { name: 'Search results pages' });
    expect(pagination).toHaveTextContent('Page 1 of 2');

    await user.click(within(pagination).getByRole('link', { name: 'Next page' }));

    expect(await screen.findByText('Showing 11–11 of 12 jobs')).toBeInTheDocument();
    expect(router.state.location.search).toBe('?work_mode=Remote&page=2');
    expect(screen.getByRole('heading', { name: 'Search results' })).toHaveFocus();
    expect(
      within(screen.getByRole('navigation', { name: 'Search results pages' })).getByRole('link', {
        name: 'Previous page',
      }),
    ).toHaveAttribute('href', '/jobs?work_mode=Remote');
  });

  it('ignores invalid filter values in the URL', async () => {
    const fetchMock = mockFetch(jobPageResponse([]));

    renderRoute('/jobs?work_mode=Anywhere&page=zero');

    await screen.findByRole('heading', { name: 'No jobs have been published yet' });
    expect(recordedRequest(fetchMock, 0).url).toBe(FIRST_PAGE);
  });

  it('offers a retry when the jobs cannot be loaded', async () => {
    mockFetch(
      new TypeError('Failed to fetch'),
      errorResponse(500),
      jobPageResponse([jobPayload()]),
    );
    const user = userEvent.setup();
    renderRoute('/jobs');

    expect(
      await screen.findByRole('heading', { name: 'We could not reach JobBoard' }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(
      await screen.findByRole('heading', { name: 'Something went wrong on our side' }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try again' }));

    expect(await screen.findByText('Showing 1–1 of 1 job')).toBeInTheDocument();
  });

  it('is linked from the header for everyone', async () => {
    mockFetch(jobPageResponse([]));

    renderRoute('/jobs');

    const main = screen.getByRole('navigation', { name: 'Main' });
    expect(within(main).getByRole('link', { name: 'Find jobs' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(within(main).queryByRole('link', { name: 'My jobs' })).not.toBeInTheDocument();
    await screen.findByRole('heading', { name: 'No jobs have been published yet' });
  });
});
