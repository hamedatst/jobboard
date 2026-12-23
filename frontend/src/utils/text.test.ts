import { describe, expect, it } from 'vitest';

import { excerpt } from './text';

describe('excerpt', () => {
  it('keeps short text and collapses whitespace', () => {
    expect(excerpt('  Build\n\nthings   together ', 50)).toBe('Build things together');
  });

  it('cuts long text at a word boundary', () => {
    expect(excerpt('Design, build and operate reliable services.', 20)).toBe('Design, build and…');
  });

  it('cuts inside a long word when there is no good boundary', () => {
    expect(excerpt('Supercalifragilistic', 10)).toBe('Supercalif…');
  });

  it('counts characters, not UTF-16 units', () => {
    expect(excerpt('😀😀😀', 3)).toBe('😀😀😀');
  });
});
