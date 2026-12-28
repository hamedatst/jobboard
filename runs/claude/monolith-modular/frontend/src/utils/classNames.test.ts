import { describe, expect, it } from 'vitest';

import { classNames } from './classNames';

describe('classNames', () => {
  it('joins truthy class names with a single space', () => {
    expect(classNames('button', 'primary')).toBe('button primary');
  });

  it.each([false, null, undefined, ''] as const)('skips the falsy value %o', (value) => {
    expect(classNames('link', value)).toBe('link');
  });
});
