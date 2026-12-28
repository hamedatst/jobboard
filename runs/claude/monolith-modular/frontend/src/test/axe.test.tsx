import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { expectNoAccessibilityViolations } from './axe';

describe('expectNoAccessibilityViolations', () => {
  it('fails when the document contains an accessibility violation', async () => {
    render(
      <main>
        <h1>Example</h1>
        <button type="button" />
      </main>,
    );

    await expect(expectNoAccessibilityViolations()).rejects.toThrow(/button-name/);
  });
});
