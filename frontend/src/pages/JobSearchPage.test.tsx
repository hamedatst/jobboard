import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { callsTo, jsonResponse, mockApi } from '../test/fetchMocks';
import { apiJob, apiJobs, jobPage, pageOf } from '../test/jobFixtures';
import { renderRoute } from '../test/renderRoute';

/** The `GET /api/jobs` query parameters of each request so far. */
function searches(fetchMock: ReturnType<typeof mockApi>): Record<string, string>[] {
  return callsTo(fetchMock, 'GET /api/jobs').map((call) => Object.fromEntries(call.query));
}

function resultTitles(): string[] {
  const list = screen.getByRole('region', { name: /results|Latest jobs/ });
  return within(list)
    .getAllByRole('heading', { level: 3 })
    .map((heading) => heading.textContent);
}

describe('job search page', () => {
  it('lists the latest published jobs with their key facts', async () => {
    const fetchMock = mockApi({
      'GET /api/jobs': pageOf([
        apiJob({ id: 9, title: 'Product Designer', company_name: 'Studio Nine' }),
        apiJob({ id: 4, title: 'Backend Engineer', work_mode: 'Remote' }),
      ]),
    });
    renderRoute('/');

    expect(screen.getByText('Loading jobs…')).toBeInTheDocument();
    expect(await screen.findByText('2 jobs found.')).toBeInTheDocument();
    expect(resultTitles()).toEqual(['Product Designer', 'Backend Engineer']);
    expect(screen.getByRole('heading', { level: 2, name: 'Latest jobs' })).toBeInTheDocument();

    const card = screen.getByRole('article', { name: 'Backend Engineer' });
    expect(within(card).getByRole('link', { name: 'Backend Engineer' })).toHaveAttribute(
      'href',
      '/jobs/4',
    );
    expect(within(card).getByText('Acme Corp')).toBeInTheDocument();
    expect(within(card).getByText('Remote')).toBeInTheDocument();
    expect(within(card).getByText('Full-time')).toBeInTheDocument();
    expect(within(card).getByText('Berlin, Germany')).toBeInTheDocument();
    expect(
      within(card)
        .getByText(/^Posted/)
        .querySelector('time'),
    ).toHaveAttribute('datetime', '2026-05-04T09:30:00+00:00');
    expect(searches(fetchMock)).toEqual([{}]);
  });

  it('searches with keywords and filters, then shows the criteria in the URL', async () => {
    const fetchMock = mockApi({ 'GET /api/jobs': pageOf([apiJob()]) });
    const user = userEvent.setup();
    const { router } = renderRoute('/?page=3');
    await screen.findByText('1 job found.');

    await user.type(screen.getByRole('searchbox', { name: 'Job title or company' }), ' engineer ');
    await user.type(screen.getByRole('searchbox', { name: 'Location' }), 'Berlin');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Work mode' }), 'Hybrid');
    await user.selectOptions(
      screen.getByRole('combobox', { name: 'Employment type' }),
      'Full-time',
    );
    await user.click(screen.getByRole('button', { name: 'Search jobs' }));

    await waitFor(() => {
      expect(searches(fetchMock)).toHaveLength(2);
    });
    // A new search starts on the first page.
    expect(searches(fetchMock)[1]).toEqual({
      q: 'engineer',
      location: 'Berlin',
      work_mode: 'Hybrid',
      employment_type: 'Full-time',
    });
    expect(router.state.location.search).toBe(
      '?q=engineer&location=Berlin&work_mode=Hybrid&employment_type=Full-time',
    );
    expect(await screen.findByRole('heading', { name: 'Search results' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Search jobs' })).toHaveFocus();
  });

  it('restores the criteria from the URL and follows Back and Forward', async () => {
    const fetchMock = mockApi({ 'GET /api/jobs': pageOf([apiJob()]) });
    const user = userEvent.setup();
    const { router } = renderRoute('/?q=data&work_mode=Remote&employment_type=Internship');
    await screen.findByText('1 job found.');
    const keywords = screen.getByRole('searchbox', { name: 'Job title or company' });

    expect(keywords).toHaveValue('data');
    expect(screen.getByRole('combobox', { name: 'Work mode' })).toHaveValue('Remote');
    expect(screen.getByRole('combobox', { name: 'Employment type' })).toHaveValue('Internship');

    await user.clear(keywords);
    await user.type(keywords, 'design');
    await user.click(screen.getByRole('button', { name: 'Search jobs' }));
    await waitFor(() => {
      expect(searches(fetchMock)).toHaveLength(2);
    });

    await act(() => router.navigate(-1));

    expect(screen.getByRole('searchbox', { name: 'Job title or company' })).toHaveValue('data');
    await waitFor(() => {
      expect(searches(fetchMock)).toHaveLength(3);
    });
    expect(searches(fetchMock)[2]).toEqual({
      q: 'data',
      work_mode: 'Remote',
      employment_type: 'Internship',
    });
  });

  it('ignores invalid criteria in the URL', async () => {
    const fetchMock = mockApi({ 'GET /api/jobs': pageOf([apiJob()]) });
    renderRoute('/?work_mode=Office&employment_type=full-time&page=-4');

    await screen.findByText('1 job found.');

    expect(searches(fetchMock)).toEqual([{}]);
    expect(screen.getByRole('combobox', { name: 'Work mode' })).toHaveValue('');
  });

  it('moves between pages of results and focuses the results heading', async () => {
    const fetchMock = mockApi({
      'GET /api/jobs': ({ query }) =>
        query.get('page') === '2'
          ? jsonResponse(200, jobPage(apiJobs(3), { page: 2, total: 13 }))
          : jsonResponse(200, jobPage(apiJobs(10), { total: 13 })),
    });
    const user = userEvent.setup();
    const { router } = renderRoute('/?q=job');

    expect(await screen.findByText('Showing 1–10 of 13 jobs.')).toBeInTheDocument();
    const pages = screen.getByRole('navigation', { name: 'Search results pages' });
    expect(within(pages).getByRole('link', { name: 'Page 1' })).toHaveAttribute(
      'aria-current',
      'page',
    );

    await user.click(within(pages).getByRole('link', { name: 'Next page' }));

    expect(await screen.findByText('Showing 11–13 of 13 jobs.')).toBeInTheDocument();
    expect(router.state.location.search).toBe('?q=job&page=2');
    expect(searches(fetchMock)[1]).toEqual({ q: 'job', page: '2' });
    expect(screen.getByRole('heading', { name: 'Search results' })).toHaveFocus();
    expect(resultTitles()).toHaveLength(3);
  });

  it('suggests clearing the search when nothing matches', async () => {
    mockApi({
      'GET /api/jobs': ({ query }) => jsonResponse(200, jobPage(query.has('q') ? [] : [apiJob()])),
    });
    const user = userEvent.setup();
    const { router } = renderRoute('/?q=astronaut');

    expect(
      await screen.findByRole('heading', { name: 'No jobs match your search' }),
    ).toBeInTheDocument();
    expect(screen.getByText('No jobs found.')).toBeInTheDocument();

    await user.click(screen.getByRole('link', { name: 'Clear search' }));

    expect(router.state.location.search).toBe('');
    expect(await screen.findByText('1 job found.')).toBeInTheDocument();
    expect(screen.getByRole('searchbox', { name: 'Job title or company' })).toHaveValue('');
    // The activated link disappeared; keyboard focus continues at the results.
    expect(screen.getByRole('heading', { name: 'Latest jobs' })).toHaveFocus();
  });

  it('offers to clear the search whenever criteria narrow the results', async () => {
    mockApi({ 'GET /api/jobs': pageOf([apiJob()]) });
    const user = userEvent.setup();
    const { router } = renderRoute('/?q=engineer&work_mode=Hybrid');

    expect(await screen.findByText('1 job found.')).toBeInTheDocument();
    await user.click(screen.getByRole('link', { name: 'Clear search' }));

    expect(router.state.location.search).toBe('');
    expect(await screen.findByRole('heading', { name: 'Latest jobs' })).toHaveFocus();
    expect(screen.queryByRole('link', { name: 'Clear search' })).not.toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Work mode' })).toHaveValue('');
  });

  it('explains when no jobs have been published yet', async () => {
    mockApi({ 'GET /api/jobs': pageOf([]) });
    renderRoute('/');

    expect(
      await screen.findByRole('heading', { name: 'No jobs have been published yet' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Clear search' })).not.toBeInTheDocument();
  });

  it('offers the first page when the requested page is past the end', async () => {
    mockApi({ 'GET /api/jobs': pageOf([], { page: 9, total: 4 }) });
    renderRoute('/?page=9');

    expect(
      await screen.findByRole('heading', { name: 'This page has no results' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to the first page' })).toHaveAttribute('href', '/');
  });

  it('reports failures without technical details and can try again', async () => {
    let available = false;
    mockApi({
      'GET /api/jobs': () =>
        available
          ? jsonResponse(200, jobPage([apiJob()]))
          : jsonResponse(503, { detail: 'The service is temporarily unavailable.' }),
    });
    const user = userEvent.setup();
    renderRoute('/');

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('We couldn’t load jobs');
    expect(alert).toHaveTextContent('Something went wrong on our side.');

    available = true;
    await user.click(within(alert).getByRole('button', { name: 'Try again' }));

    expect(await screen.findByText('1 job found.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Latest jobs' })).toHaveFocus();
  });

  it('explains search criteria the API rejects', async () => {
    mockApi({
      'GET /api/jobs': () =>
        jsonResponse(422, { detail: [{ loc: ['query', 'q'], msg: 'invalid', type: 'x' }] }),
    });
    renderRoute('/?q=%00');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'These search criteria can’t be used. Change or clear the search and try again.',
    );
  });

  it('shortens over-long criteria from the URL before searching', async () => {
    const fetchMock = mockApi({ 'GET /api/jobs': pageOf([]) });
    renderRoute(`/?q=${'a'.repeat(300)}`);

    await screen.findByRole('heading', { name: 'No jobs match your search' });

    expect(searches(fetchMock)[0]?.q).toBe('a'.repeat(200));
  });

  it('opens a job and links back to the same search results', async () => {
    mockApi({
      'GET /api/jobs': pageOf([apiJob()]),
      'GET /api/jobs/7': () => jsonResponse(200, apiJob()),
    });
    const user = userEvent.setup();
    const { router } = renderRoute('/?q=backend');

    await user.click(await screen.findByRole('link', { name: 'Backend Engineer' }));

    expect(router.state.location.pathname).toBe('/jobs/7');
    await user.click(await screen.findByRole('link', { name: 'Back to search results' }));
    expect(router.state.location.search).toBe('?q=backend');
  });
});
