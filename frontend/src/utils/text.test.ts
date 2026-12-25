import { describe, expect, it } from 'vitest';

import { formatCount, formatDate, formatNumber, onDifferentDates } from './format';
import { collapseWhitespace, countCharacters, excerpt, truncate } from './text';

describe('text helpers', () => {
  it('counts Unicode characters, not UTF-16 code units', () => {
    expect(countCharacters('Café 🚀')).toBe(6);
  });

  it('collapses whitespace', () => {
    expect(collapseWhitespace('  First line\n\n  second\tline ')).toBe('First line second line');
  });

  it('shortens long text at a word boundary', () => {
    expect(excerpt('Short text', 50)).toBe('Short text');
    expect(excerpt('Build and operate the APIs behind our platform.', 20)).toBe(
      'Build and operate…',
    );
    expect(excerpt('Supercalifragilisticexpialidocious', 10)).toBe('Supercalif…');
  });

  it('truncates to a number of characters', () => {
    expect(truncate('🚀🚀🚀', 2)).toBe('🚀🚀');
    expect(truncate('abc', 5)).toBe('abc');
  });
});

describe('formatting', () => {
  it('formats dates, numbers and counts', () => {
    expect(formatDate('2026-12-24T12:00:00Z')).toBe('Dec 24, 2026');
    expect(formatDate('not a date')).toBe('');
    expect(formatNumber(5000)).toBe('5,000');
    expect(formatCount(1, 'job')).toBe('1 job');
    expect(formatCount(1200, 'job')).toBe('1,200 jobs');
    expect(formatCount(2, 'job posting', 'job postings')).toBe('2 job postings');
  });

  it('compares timestamps by their displayed date', () => {
    // One hour apart: the same date in every time zone.
    expect(onDifferentDates('2026-12-24T10:00:00Z', '2026-12-24T11:00:00Z')).toBe(false);
    expect(onDifferentDates('2026-12-24T12:00:00Z', '2026-12-26T12:00:00Z')).toBe(true);
  });
});
