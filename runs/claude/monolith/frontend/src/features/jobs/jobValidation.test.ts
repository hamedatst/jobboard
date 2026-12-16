import { describe, expect, it } from 'vitest';
import { characterCount } from '../../lib/format';
import { readPageNumber } from '../../lib/pagination';
import { readEmployerJobsNotice, readReturnSearch } from './jobNavigationState';
import {
  EMPTY_SEARCH,
  hasActiveFilters,
  jobSearchToParams,
  parseJobId,
  readJobSearch,
} from './jobSearchParams';
import { EMPTY_JOB_FORM, toJobInput, validateJob } from './jobValidation';

const VALID = {
  title: 'Backend Engineer',
  companyName: 'Acme Corp',
  location: 'Ferrara',
  workMode: 'Hybrid',
  employmentType: 'Full-time',
  description: 'Build and maintain the services behind our platform.',
};

describe('job form validation', () => {
  it('accepts valid values', () => {
    expect(validateJob(VALID)).toEqual({});
  });

  it('asks for every field of an empty form', () => {
    expect(validateJob(EMPTY_JOB_FORM)).toEqual({
      title: 'Enter a job title.',
      companyName: 'Enter the company name.',
      location: 'Enter a location.',
      description: 'Enter a job description.',
      workMode: 'Choose a work mode.',
      employmentType: 'Choose an employment type.',
    });
  });

  it.each([
    ['title', 'AB', 'Job title must be at least 3 characters.'],
    ['title', 'x'.repeat(121), 'Job title must be at most 120 characters.'],
    ['title', '   ab   ', 'Job title must be at least 3 characters.'],
    ['companyName', 'A', 'Company name must be at least 2 characters.'],
    ['companyName', 'x'.repeat(101), 'Company name must be at most 100 characters.'],
    ['location', 'R', 'Location must be at least 2 characters.'],
    ['location', 'x'.repeat(101), 'Location must be at most 100 characters.'],
    ['description', 'x'.repeat(29), 'Description must be at least 30 characters.'],
    ['description', 'x'.repeat(5001), 'Description must be at most 5,000 characters.'],
    ['workMode', 'remote', 'Choose a work mode.'],
    ['employmentType', 'Contract', 'Choose an employment type.'],
  ])('rejects %s = %j', (field, value, message) => {
    expect(validateJob({ ...VALID, [field]: value })).toEqual({ [field]: message });
  });

  it.each([
    ['title', 'ABC'],
    ['title', 'x'.repeat(120)],
    ['companyName', 'AB'],
    ['location', 'x'.repeat(100)],
    ['description', 'x'.repeat(30)],
    ['description', 'x'.repeat(5000)],
  ])('accepts the boundary value for %s', (field, value) => {
    expect(validateJob({ ...VALID, [field]: value })).toEqual({});
  });

  it('counts characters like the API: trimmed, in code points', () => {
    expect(characterCount('  🙂🙂🙂  ')).toBe(3);
    expect(validateJob({ ...VALID, title: '🙂🙂🙂' })).toEqual({});
  });

  it('trims values for the API', () => {
    expect(toJobInput({ ...VALID, title: '  Backend Engineer ', location: ' Ferrara ' })).toEqual({
      ...VALID,
      title: 'Backend Engineer',
      location: 'Ferrara',
    });
  });
});

describe('job search URL parameters', () => {
  it('reads a complete search', () => {
    const params = new URLSearchParams(
      'q=acme&location=ferrara&work_mode=Remote&employment_type=Internship&page=2',
    );

    expect(readJobSearch(params)).toEqual({
      query: 'acme',
      location: 'ferrara',
      workMode: 'Remote',
      employmentType: 'Internship',
      page: 2,
    });
  });

  it('ignores values the API would reject', () => {
    const params = new URLSearchParams('work_mode=remote&employment_type=Contract&page=-3');

    expect(readJobSearch(params)).toEqual(EMPTY_SEARCH);
  });

  it.each([
    [null, 1],
    ['abc', 1],
    ['0', 1],
    ['1.5', 1],
    ['9999999', 1],
    ['4', 4],
  ])('reads page %j as %i', (value, page) => {
    expect(readPageNumber(value)).toBe(page);
  });

  it('writes only filters that are set, and the page from 2 on', () => {
    expect(jobSearchToParams(EMPTY_SEARCH).toString()).toBe('');
    expect(
      jobSearchToParams({
        ...EMPTY_SEARCH,
        query: ' acme ',
        workMode: 'Hybrid',
        page: 2,
      }).toString(),
    ).toBe('q=acme&work_mode=Hybrid&page=2');
  });

  it('knows whether any filter is active', () => {
    expect(hasActiveFilters(EMPTY_SEARCH)).toBe(false);
    expect(hasActiveFilters({ ...EMPTY_SEARCH, query: '   ' })).toBe(false);
    expect(hasActiveFilters({ ...EMPTY_SEARCH, employmentType: 'Part-time' })).toBe(true);
  });

  it.each([
    ['12', 12],
    ['2147483647', 2147483647],
    ['2147483648', null],
    ['0', null],
    ['012', null],
    ['abc', null],
    [undefined, null],
  ])('parses job id %j as %j', (value, id) => {
    expect(parseJobId(value)).toBe(id);
  });
});

describe('job navigation state', () => {
  it('accepts only a query string as the search to return to', () => {
    expect(readReturnSearch({ returnSearch: '?q=acme&page=2' })).toBe('?q=acme&page=2');
    expect(readReturnSearch({ returnSearch: 'https://evil.example' })).toBe('');
    expect(readReturnSearch({ returnSearch: '//evil.example' })).toBe('');
    expect(readReturnSearch(null)).toBe('');
  });

  it('reads the notice shown after saving a job', () => {
    expect(readEmployerJobsNotice({ notice: { kind: 'created', jobTitle: 'Analyst' } })).toEqual({
      kind: 'created',
      jobTitle: 'Analyst',
    });
    expect(readEmployerJobsNotice({ notice: { kind: 'deleted', jobTitle: 'X' } })).toBeNull();
    expect(readEmployerJobsNotice('created')).toBeNull();
  });
});
