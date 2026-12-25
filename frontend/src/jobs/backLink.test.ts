import { describe, expect, it } from 'vitest';

import { jobPageBackLink } from './backLink';

describe('jobPageBackLink', () => {
  it.each([
    ['/jobs?q=engineer&location=berlin&page=2', 'Back to search results'],
    ['/jobs', 'Back to search results'],
    ['/employer/jobs?page=3', 'Back to my jobs'],
    ['/applications', 'Back to my applications'],
    ['/employer/jobs/7/applications?page=2', 'Back to applicants'],
  ])('leads back to %s', (from, label) => {
    expect(jobPageBackLink({ from })).toEqual({ to: from, label });
  });

  it.each([
    ['no location state', undefined],
    ['another page', { from: '/' }],
    ['a job page', { from: '/jobs/7' }],
    ['a path that only starts like a list', { from: '/jobsearch' }],
    ['an external address', { from: 'https://example.com/jobs' }],
    ['a protocol-relative address', { from: '//example.com/jobs' }],
  ])('falls back to the job search for %s', (_case, state) => {
    expect(jobPageBackLink(state)).toEqual({ to: '/jobs', label: 'Browse all jobs' });
  });
});
