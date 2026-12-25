/**
 * A static check of stylesheets for fixed widths that cannot fit a narrow
 * viewport. It complements, but does not replace, checking the layout in a
 * browser (jsdom computes no layout).
 */

export interface Declaration {
  selector: string;
  /** The preludes of the enclosing at-rules, e.g. `@media (min-width: 40rem)`. */
  atRules: string[];
  property: string;
  value: string;
}

export interface WidthViolation extends Declaration {
  /** The fixed length in pixels (1rem = 16px). */
  pixels: number;
}

const PIXELS_PER_UNIT: Record<string, number> = { px: 1, rem: 16, em: 16 };

/** Properties whose fixed lengths force a minimum width on the box. */
const WIDTH_PROPERTIES = new Set([
  'width',
  'min-width',
  'inline-size',
  'min-inline-size',
  'flex-basis',
  'grid-template-columns',
]);

/** The declarations of `css`, with their selector and enclosing at-rules. */
export function declarationsOf(css: string): Declaration[] {
  const source = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const blocks: string[] = [];
  const declarations: Declaration[] = [];
  let buffer = '';

  function addDeclaration() {
    const text = buffer.trim();
    buffer = '';
    const colon = text.indexOf(':');
    const selector = blocks.at(-1);
    if (colon <= 0 || selector === undefined || selector.startsWith('@')) {
      return;
    }
    declarations.push({
      selector,
      atRules: blocks.filter((prelude) => prelude.startsWith('@')),
      property: text.slice(0, colon).trim(),
      value: text.slice(colon + 1).trim(),
    });
  }

  for (const character of source) {
    if (character === '{') {
      blocks.push(buffer.trim());
      buffer = '';
    } else if (character === '}') {
      addDeclaration();
      blocks.pop();
    } else if (character === ';') {
      addDeclaration();
    } else {
      buffer += character;
    }
  }
  return declarations;
}

/** Removes `min(…)` expressions, which never force their larger argument. */
function withoutMinFunctions(value: string): string {
  let result = value;
  let previous;
  do {
    previous = result;
    result = result.replace(/\bmin\([^()]*\)/g, '');
  } while (result !== previous);
  return result;
}

/** The largest fixed length in `value`, in pixels (0 if there is none). */
function largestFixedLength(value: string): number {
  let largest = 0;
  for (const match of withoutMinFunctions(value).matchAll(/(\d*\.?\d+)(px|rem|em)\b/g)) {
    const [, amount = '0', unit = 'px'] = match;
    largest = Math.max(largest, Number(amount) * (PIXELS_PER_UNIT[unit] ?? 1));
  }
  return largest;
}

/** The basis of a `flex` shorthand that cannot shrink (`flex: 1 0 20rem`), if any. */
function rigidFlexBasis(value: string): string | undefined {
  const [, shrink, basis] = value.split(/\s+/);
  return shrink === '0' ? basis : undefined;
}

/**
 * Declarations outside `min-width` media queries that force a box to be wider
 * than `maxPixels`. Rules inside `@media (min-width: …)` apply only to wider
 * viewports and are skipped; custom properties are not checked.
 */
export function fixedWidthViolations(css: string, maxPixels: number): WidthViolation[] {
  const violations: WidthViolation[] = [];
  for (const declaration of declarationsOf(css)) {
    if (declaration.atRules.some((prelude) => prelude.includes('min-width'))) {
      continue;
    }
    let value: string | undefined;
    if (WIDTH_PROPERTIES.has(declaration.property)) {
      value = declaration.value;
    } else if (declaration.property === 'flex') {
      value = rigidFlexBasis(declaration.value);
    }
    const pixels = value === undefined ? 0 : largestFixedLength(value);
    if (pixels > maxPixels) {
      violations.push({ ...declaration, pixels });
    }
  }
  return violations;
}
