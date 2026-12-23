import { describe, expect, it } from 'vitest';

import { parseJobId, readBackLink, readJobNotice } from './jobNavigation';
import { readJobSearch } from './jobSearchParams';

describe('readJobSearch', () => {
  it('reads the criteria from the URL', () => {
    expect(
      readJobSearch(
        new URLSearchParams(
          'q=+Engineer+&location=Berlin&work_mode=Remote&employment_type=Internship&page=2',
        ),
      ),
    ).toEqual({
      query: 'Engineer',
      location: 'Berlin',
      workMode: 'Remote',
      employmentType: 'Internship',
      page: 2,
    });
  });

  it('shortens over-long text to the length the API accepts', () => {
    const search = readJobSearch(
      new URLSearchParams({ q: `  ${'é'.repeat(250)}`, location: `${'x'.repeat(199)} y` }),
    );

    expect(Array.from(search.query)).toHaveLength(200);
    expect(search.location).toBe('x'.repeat(199));
  });

  it('ignores invalid values', () => {
    expect(
      readJobSearch(new URLSearchParams('work_mode=remote&employment_type=Contract&page=-1')),
    ).toEqual({ query: '', location: '', workMode: null, employmentType: null, page: 1 });
  });
});

describe('readBackLink', () => {
  it.each([
    [{ from: '/?q=data&page=2' }, { to: '/?q=data&page=2', label: 'Back to search results' }],
    [{ from: '/' }, { to: '/', label: 'Back to search results' }],
    [
      { from: '/employer/jobs?page=2' },
      { to: '/employer/jobs?page=2', label: 'Back to your jobs' },
    ],
    [
      { from: '/applications?page=3' },
      { to: '/applications?page=3', label: 'Back to your applications' },
    ],
    [
      { from: '/employer/jobs/7/applications' },
      { to: '/employer/jobs/7/applications', label: 'Back to applicants' },
    ],
    [{ from: '/employer/jobs/7/applicationsx' }, { to: '/', label: 'Browse all jobs' }],
    [{ from: 'https://evil.example/' }, { to: '/', label: 'Browse all jobs' }],
    [{ from: '//evil.example/' }, { to: '/', label: 'Browse all jobs' }],
    [null, { to: '/', label: 'Browse all jobs' }],
  ])('reads %j', (state, link) => {
    expect(readBackLink(state)).toEqual(link);
  });
});

describe('readJobNotice', () => {
  it('accepts well-formed notices only', () => {
    expect(readJobNotice({ notice: { kind: 'created', title: 'Analyst' } })).toEqual({
      kind: 'created',
      title: 'Analyst',
    });
    expect(readJobNotice({ notice: { kind: 'deleted', title: 'Analyst' } })).toBeNull();
    expect(readJobNotice({ notice: { kind: 'updated' } })).toBeNull();
    expect(readJobNotice(undefined)).toBeNull();
  });
});

describe('parseJobId', () => {
  it.each([
    ['7', 7],
    ['123456', 123456],
    ['0', null],
    ['07', null],
    ['-1', null],
    ['abc', null],
    ['1.5', null],
    ['99999999999999999', null],
    [undefined, null],
  ])('parses %j', (value, id) => {
    expect(parseJobId(value)).toBe(id);
  });
});
