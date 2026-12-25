import { describe, expect, it } from 'vitest';

import { declarationsOf, fixedWidthViolations } from '../test/cssAudit';

/** Every stylesheet of the application, as source text. */
const STYLESHEETS = import.meta.glob<string>('../**/*.css', {
  query: '?raw',
  import: 'default',
  eager: true,
});

/** The narrowest viewport of the SRS (UI-04) minus the page gutters (2 × 16 px). */
const NARROWEST_CONTENT_PX = 320 - 2 * 16;

/** The page itself may be as wide as the narrowest viewport. */
const ALLOWED = new Set(['body min-width']);

/** `../components/ui/Button.module.css` → `components/ui/Button.module.css` (paths from `src/`). */
function sourcePath(globKey: string): string {
  return globKey.startsWith('./') ? `styles/${globKey.slice(2)}` : globKey.replace('../', '');
}

describe('responsive stylesheets (UI-04)', () => {
  const files = Object.entries(STYLESHEETS).map(([key, css]) => [sourcePath(key), css]);

  it('finds the stylesheets', () => {
    expect(files.length).toBeGreaterThan(40);
  });

  it.each(files)('%s forces no box wider than a 320 px viewport', (_file, css) => {
    const violations = fixedWidthViolations(css, NARROWEST_CONTENT_PX)
      .filter(({ selector, property }) => !ALLOWED.has(`${selector} ${property}`))
      .map(({ selector, property, value }) => `${selector} { ${property}: ${value} }`);
    expect(violations).toEqual([]);
  });
});

describe('fixedWidthViolations', () => {
  it('reports fixed widths beyond the limit outside min-width media queries', () => {
    const css = `
      .wide { width: 30rem; }
      .narrow { width: 10rem; }
      .capped { width: min(100%, 30rem); max-width: 60rem; }
      .grid { grid-template-columns: repeat(auto-fill, minmax(min(100%, 20rem), 1fr)); }
      .rigid { flex: 0 0 25rem; }
      .flexible { flex: 1 1 25rem; }
      @media (min-width: 64rem) { .columns { grid-template-columns: 1fr 22rem; } }
      @media (max-width: 30rem) { .phone { min-width: 400px; } }
      .custom { --panel-width: 40rem; }
    `;
    expect(
      fixedWidthViolations(css, 288).map(({ selector, pixels }) => [selector, pixels]),
    ).toEqual([
      ['.wide', 480],
      ['.rigid', 400],
      ['.phone', 400],
    ]);
  });

  it('records the enclosing at-rules of each declaration', () => {
    const [declaration] = declarationsOf('@media (min-width: 40rem) { .a:hover { color: red } }');
    expect(declaration).toEqual({
      selector: '.a:hover',
      atRules: ['@media (min-width: 40rem)'],
      property: 'color',
      value: 'red',
    });
  });
});
