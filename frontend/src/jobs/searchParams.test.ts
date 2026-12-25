import { describe, expect, it } from 'vitest';

import {
  NO_FILTERS,
  SEARCH_TEXT_MAX_LENGTH,
  hasActiveFilters,
  jobSearchParams,
  jobSearchPath,
  readJobSearch,
} from './searchParams';

function read(query: string) {
  return readJobSearch(new URLSearchParams(query));
}

describe('job search URL', () => {
  it('reads the filters and page of a search', () => {
    expect(
      read('q=python&location=Berlin&work_mode=Remote&employment_type=Internship&page=3'),
    ).toEqual({
      filters: {
        q: 'python',
        location: 'Berlin',
        workMode: 'Remote',
        employmentType: 'Internship',
      },
      page: 3,
    });
  });

  it('uses defaults for missing and invalid values', () => {
    expect(read('')).toEqual({ filters: NO_FILTERS, page: 1 });
    expect(read('work_mode=remote&employment_type=Contract&page=0')).toEqual({
      filters: NO_FILTERS,
      page: 1,
    });
    for (const page of ['-1', 'abc', '1.5', '2e3', '99999999', '']) {
      expect(read(`page=${page}`).page).toBe(1);
    }
  });

  it('trims search text and shortens it to the length the API accepts', () => {
    const { filters } = read(`q=${'x'.repeat(250)}&location=%20%20Rome%20`);

    expect(filters.q).toHaveLength(SEARCH_TEXT_MAX_LENGTH);
    expect(filters.location).toBe('Rome');
  });

  it('writes a canonical query with only the filters that are set', () => {
    expect(jobSearchParams({ filters: NO_FILTERS, page: 1 }).toString()).toBe('');
    expect(
      jobSearchPath({
        filters: { q: ' data ', location: '', workMode: 'On-site', employmentType: null },
        page: 2,
      }),
    ).toBe('/jobs?q=data&work_mode=On-site&page=2');
    expect(jobSearchPath({ filters: NO_FILTERS, page: 4 })).toBe('/jobs?page=4');
  });

  it('round-trips a search through the URL', () => {
    const search = {
      filters: { q: 'R&D', location: 'São Paulo', workMode: 'Hybrid', employmentType: 'Full-time' },
      page: 7,
    } as const;

    expect(readJobSearch(jobSearchParams(search))).toEqual(search);
  });

  it('knows whether any filter is active', () => {
    expect(hasActiveFilters(NO_FILTERS)).toBe(false);
    expect(hasActiveFilters({ ...NO_FILTERS, q: '   ' })).toBe(false);
    expect(hasActiveFilters({ ...NO_FILTERS, location: 'Paris' })).toBe(true);
    expect(hasActiveFilters({ ...NO_FILTERS, employmentType: 'Part-time' })).toBe(true);
  });
});
