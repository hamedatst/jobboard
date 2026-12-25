/**
 * WCAG 2.2 contrast ratios of the colors defined as CSS custom properties in
 * the design tokens. Used by the token tests, because jsdom cannot compute
 * rendered colors (axe-core's color-contrast rule is disabled there).
 */

type Rgb = readonly [number, number, number];

/** The custom properties declared in `css`, e.g. `{ '--color-text': 'var(--palette-gray-900)' }`. */
export function customProperties(css: string): Map<string, string> {
  const properties = new Map<string, string>();
  const withoutComments = css.replace(/\/\*[\s\S]*?\*\//g, '');
  for (const match of withoutComments.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) {
    const [, name, value] = match;
    if (name !== undefined && value !== undefined) {
      properties.set(name, value.trim());
    }
  }
  return properties;
}

/** The value of `name` with `var(--…)` references resolved. */
export function resolveProperty(properties: Map<string, string>, name: string): string {
  const seen = new Set<string>();
  let current = name;
  for (;;) {
    const value = properties.get(current);
    if (value === undefined) {
      throw new Error(`Unknown custom property ${current}`);
    }
    const reference = /^var\((--[\w-]+)\)$/.exec(value);
    if (reference?.[1] === undefined) {
      return value;
    }
    if (seen.has(reference[1])) {
      throw new Error(`Circular reference in ${name}`);
    }
    seen.add(reference[1]);
    current = reference[1];
  }
}

function parseHex(color: string): Rgb {
  const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(color);
  if (!match) {
    throw new Error(`Expected a #rrggbb color, got "${color}"`);
  }
  const [, red = '', green = '', blue = ''] = match;
  return [parseInt(red, 16), parseInt(green, 16), parseInt(blue, 16)];
}

/** The linear-light value of an 8-bit sRGB channel. */
function linearChannel(channel: number): number {
  const value = channel / 255;
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

function relativeLuminance([red, green, blue]: Rgb): number {
  return 0.2126 * linearChannel(red) + 0.7152 * linearChannel(green) + 0.0722 * linearChannel(blue);
}

/** The contrast ratio of two `#rrggbb` colors, from 1 to 21. */
export function contrastRatio(first: string, second: string): number {
  const a = relativeLuminance(parseHex(first));
  const b = relativeLuminance(parseHex(second));
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}
