import axe from 'axe-core';

/**
 * Audits the rendered document with axe-core and throws, listing every
 * violation, if any are found.
 * Colour contrast cannot be computed in jsdom; it is checked on the design
 * tokens (src/styles/tokens.test.ts) and in the manual smoke-test procedure.
 */
export async function expectNoAccessibilityViolations(): Promise<void> {
  const results = await axe.run(document, {
    rules: { 'color-contrast': { enabled: false } },
  });
  if (results.violations.length === 0) {
    return;
  }
  const details = results.violations.map(
    ({ id, help, nodes }) => `- ${id}: ${help} (${String(nodes.length)} element(s))`,
  );
  throw new Error(`Accessibility violations found:\n${details.join('\n')}`);
}
