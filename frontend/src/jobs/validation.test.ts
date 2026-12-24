import { describe, expect, it } from 'vitest';

import type { Job } from '../types/job';
import {
  EMPTY_JOB_FORM,
  jobChanges,
  jobFormValues,
  lengthHint,
  toJobDetails,
  validateJob,
  type JobFormValues,
} from './validation';

const VALID: JobFormValues = {
  title: 'Backend Developer',
  companyName: 'Acme Corporation',
  description: 'Build and operate the APIs behind our recruitment platform.',
  location: 'Berlin, Germany',
  workMode: 'Hybrid',
  employmentType: 'Full-time',
  status: 'Published',
};

const JOB: Job = {
  ...toJobDetails(VALID),
  id: 1,
  employerId: 1,
  status: 'Published',
  createdAt: '2026-12-01T09:00:00Z',
  updatedAt: '2026-12-01T09:00:00Z',
};

function errorsFor(values: Partial<JobFormValues>) {
  return Object.fromEntries(
    Object.entries(validateJob({ ...VALID, ...values })).filter(([, message]) => message),
  );
}

describe('job form validation', () => {
  it('accepts a complete job', () => {
    expect(errorsFor({})).toEqual({});
  });

  it('requires every field', () => {
    expect(errorsFor(EMPTY_JOB_FORM)).toEqual({
      title: 'Enter a job title.',
      companyName: 'Enter the company name.',
      description: 'Enter a description of the job.',
      location: 'Enter the location.',
      workMode: 'Choose a work mode.',
      employmentType: 'Choose an employment type.',
    });
    expect(errorsFor({ title: '   ' })).toEqual({ title: 'Enter a job title.' });
  });

  it.each([
    ['title', 3, 120, 'Job title'],
    ['companyName', 2, 100, 'Company name'],
    ['description', 30, 5000, 'Description'],
    ['location', 2, 100, 'Location'],
  ] as const)('checks the length of %s (%i to %i characters)', (field, min, max, name) => {
    expect(errorsFor({ [field]: 'x'.repeat(min) })).toEqual({});
    expect(errorsFor({ [field]: 'x'.repeat(max) })).toEqual({});
    expect(errorsFor({ [field]: ` ${'x'.repeat(min - 1)} ` })).toEqual({
      [field]: `${name} must be at least ${String(min)} characters.`,
    });
    expect(errorsFor({ [field]: 'x'.repeat(max + 1) })).toEqual({
      [field]: `${name} must be at most ${max.toLocaleString('en-US')} characters.`,
    });
  });

  it('counts characters as the backend does (an emoji is one character)', () => {
    expect(errorsFor({ title: '🚀🚀🚀' })).toEqual({});
    expect(errorsFor({ companyName: '🚀'.repeat(101) })).toEqual({
      companyName: 'Company name must be at most 100 characters.',
    });
  });

  it('describes the allowed length of a field', () => {
    expect(lengthHint('description')).toBe('Between 30 and 5,000 characters.');
  });
});

describe('job form values', () => {
  it('trims the text of submitted details', () => {
    expect(toJobDetails({ ...VALID, title: '  Backend Developer  ' }).title).toBe(
      'Backend Developer',
    );
  });

  it('refuses incomplete values', () => {
    expect(() => toJobDetails({ ...VALID, workMode: null })).toThrow();
  });

  it('round-trips an existing job without changes', () => {
    expect(jobChanges(JOB, jobFormValues(JOB))).toEqual({});
  });

  it('lists only the changed fields, ignoring surrounding whitespace', () => {
    const values = {
      ...jobFormValues(JOB),
      title: ` ${JOB.title} `,
      location: 'Remote (EU)',
      workMode: 'Remote',
      status: 'Closed',
    } as const;

    expect(jobChanges(JOB, values)).toEqual({
      location: 'Remote (EU)',
      workMode: 'Remote',
      status: 'Closed',
    });
  });
});
