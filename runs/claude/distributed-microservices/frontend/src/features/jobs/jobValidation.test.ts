import { describe, expect, it } from 'vitest';

import {
  EMPTY_JOB_DRAFT,
  type JobDraft,
  draftFromJob,
  jobDetailsFromDraft,
  validateJob,
} from './jobValidation';

const VALID: JobDraft = {
  title: 'Backend Engineer',
  companyName: 'Acme Corp',
  location: 'Berlin',
  description: 'Build and operate the services behind our platform.',
  workMode: 'Remote',
  employmentType: 'Full-time',
  status: 'Published',
};

describe('validateJob', () => {
  it('accepts a complete draft', () => {
    expect(validateJob(VALID)).toEqual({});
  });

  it('requires every field', () => {
    expect(validateJob(EMPTY_JOB_DRAFT)).toEqual({
      title: 'Enter a job title.',
      companyName: 'Enter a company name.',
      location: 'Enter a location.',
      description: 'Enter a job description.',
      workMode: 'Choose a work mode.',
      employmentType: 'Choose an employment type.',
    });
  });

  it.each([
    ['title', 'ab', 'Use 3 to 120 characters for the job title.'],
    ['title', 'x'.repeat(121), 'Use 3 to 120 characters for the job title.'],
    ['companyName', 'A', 'Use 2 to 100 characters for the company name.'],
    ['companyName', 'x'.repeat(101), 'Use 2 to 100 characters for the company name.'],
    ['location', 'B', 'Use 2 to 100 characters for the location.'],
    ['description', 'Too short.', 'Use 30 to 5,000 characters for the job description.'],
    ['description', 'x'.repeat(5001), 'Use 30 to 5,000 characters for the job description.'],
  ] as const)('rejects %s with an out-of-range length', (field, value, message) => {
    expect(validateJob({ ...VALID, [field]: value })).toEqual({ [field]: message });
  });

  it('accepts the boundary lengths', () => {
    expect(
      validateJob({
        ...VALID,
        title: 'x'.repeat(120),
        companyName: 'xx',
        location: 'x'.repeat(100),
        description: 'x'.repeat(5000),
      }),
    ).toEqual({});
  });

  it('measures trimmed text in characters, as the API does', () => {
    expect(validateJob({ ...VALID, title: '   ab   ' }).title).toBeDefined();
    expect(validateJob({ ...VALID, title: '😀😀😀' }).title).toBeUndefined();
    expect(validateJob({ ...VALID, title: '   ' }).title).toBe('Enter a job title.');
  });
});

describe('jobDetailsFromDraft', () => {
  it('trims the text fields', () => {
    expect(jobDetailsFromDraft({ ...VALID, title: '  Backend Engineer ' }).title).toBe(
      'Backend Engineer',
    );
  });

  it('refuses drafts without the required choices', () => {
    expect(() => jobDetailsFromDraft({ ...VALID, workMode: '' })).toThrow();
  });

  it('round-trips through draftFromJob', () => {
    const details = jobDetailsFromDraft(VALID);
    expect(draftFromJob({ ...details, status: 'Closed' })).toEqual({ ...VALID, status: 'Closed' });
  });
});
