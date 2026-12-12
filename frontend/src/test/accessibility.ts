import axe from 'axe-core';
import { expect } from 'vitest';

/**
 * Runs axe-core against the rendered document and fails with a readable list of violations.
 * jsdom has no layout or canvas, so the colour-contrast rule cannot be evaluated here; it is
 * disabled and covered instead by the documented token contrast ratios and browser checks.
 */
export async function expectNoAccessibilityViolations(): Promise<void> {
  const results = await axe.run(document, {
    resultTypes: ['violations'],
    rules: { 'color-contrast': { enabled: false } },
  });
  const violations = results.violations.map(
    (violation) =>
      `${violation.id}: ${violation.help} -> ${violation.nodes
        .map((node) => node.target.join(' '))
        .join(', ')}`,
  );
  expect(violations).toEqual([]);
}
