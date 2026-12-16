/*
 * Static checks for the stylesheets (UI-04, UI-07, UI-10), run by `npm run lint:styles`:
 *
 * 1. Design tokens: every `var(--…)` refers to a token defined in src/styles/tokens.css, and
 *    colours are written only there (components use the tokens).
 * 2. CSS Modules: every `styles.name` used in a component exists in its stylesheet, and every
 *    class in a stylesheet is used. (Vitest stubs CSS Modules, so tests cannot catch this.)
 * 3. Narrow screens: outside media queries, no width, minimum width, or flex basis is larger
 *    than the content width at 320 px (288 px), so no fixed box forces horizontal scrolling.
 *    Long words may break anywhere: the body sets `overflow-wrap: anywhere`, nothing overrides
 *    it, and `white-space: nowrap` is limited to short, fixed labels.
 * 4. Overlap: absolute or fixed positioning is limited to reviewed cases that cannot cover a
 *    control (the skip link, visually hidden text, the job card's stretched link).
 * 5. Contrast: the token pairs used for text and controls meet WCAG 2.2 AA.
 *
 * Runs with Node's built-in TypeScript support (Node >= 22.18); no dependencies.
 */
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..', 'src');
const TOKENS_FILE = path.join(ROOT, 'styles', 'tokens.css');

/** Content width at the narrowest supported viewport: 320 px minus 2 × 16 px page padding. */
const MAX_FIXED_WIDTH_PX = 288;
const ROOT_FONT_SIZE_PX = 16;

/** Reviewed uses of absolute/fixed positioning, as `file: selector`. */
const ALLOWED_POSITIONING = new Set([
  'components/layout/SkipLink.module.css: .skipLink',
  'styles/global.css: .visually-hidden',
  'features/jobs/JobCard.module.css: .link::after',
]);

/** Reviewed uses of `white-space: nowrap`: status badges (one word) and visually hidden text. */
const ALLOWED_NOWRAP = new Set([
  'components/ui/StatusBadge.module.css: .badge',
  'styles/global.css: .visually-hidden',
]);

const GLOBAL_STYLES = path.join(ROOT, 'styles', 'global.css');

/** Foreground and background tokens that are used together, with the required ratio. */
const CONTRAST_PAIRS: readonly [foreground: string, background: string, minimum: number][] = [
  // Body and secondary text on every surface.
  ...['bg', 'surface', 'surface-muted', 'primary-subtle', 'info-bg'].flatMap(
    (surface): [string, string, number][] => [
      ['text', surface, 4.5],
      ['text-muted', surface, 4.5],
    ],
  ),
  // Links, the brand colour used as text (eyebrows, active navigation), and buttons.
  ['link', 'surface', 4.5],
  ['link', 'bg', 4.5],
  ['link', 'primary-subtle', 4.5],
  ['link-hover', 'surface', 4.5],
  ['primary', 'surface', 4.5],
  ['primary', 'primary-subtle', 4.5],
  ['primary-contrast', 'primary', 4.5],
  ['primary-contrast', 'primary-hover', 4.5],
  ['danger-text', 'surface', 4.5],
  // Status messages and badges: their own text colour and body text on the tinted background.
  ...['success', 'danger', 'warning', 'info'].flatMap((tone): [string, string, number][] => [
    [`${tone}-text`, `${tone}-bg`, 4.5],
    ['text', `${tone}-bg`, 4.5],
  ]),
  ['neutral-text', 'neutral-bg', 4.5],
  // Non-text contrast: control borders and the focus ring (WCAG 1.4.11).
  ['border-strong', 'surface', 3],
  ['border-strong', 'bg', 3],
  ['focus', 'surface', 3],
  ['focus', 'bg', 3],
  ['focus', 'primary-subtle', 3],
];

const errors: string[] = [];

function report(file: string, message: string): void {
  errors.push(`${path.relative(ROOT, file)}: ${message}`);
}

function listFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(directory, entry.name);
    return entry.isDirectory() ? listFiles(full) : [full];
  });
}

function withoutComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, ' '));
}

interface Rule {
  selector: string;
  declarations: string;
  /** True inside `@media` (or another conditional at-rule). */
  conditional: boolean;
}

/** Splits a stylesheet into rules; nested at-rules such as `@media` mark their rules. */
function parseRules(css: string): Rule[] {
  const rules: Rule[] = [];
  const stack: string[] = [];
  let buffer = '';
  for (const character of withoutComments(css)) {
    if (character === '{') {
      stack.push(buffer.trim());
      buffer = '';
    } else if (character === '}') {
      const header = stack.pop() ?? '';
      if (!header.startsWith('@')) {
        rules.push({
          selector: header,
          declarations: buffer,
          conditional: stack.some((outer) => outer.startsWith('@')),
        });
      }
      buffer = '';
    } else {
      buffer += character;
    }
  }
  return rules;
}

function declarationsOf(rule: Rule): [property: string, value: string][] {
  return rule.declarations
    .split(';')
    .map((declaration) => declaration.trim())
    .filter((declaration) => declaration.includes(':'))
    .map((declaration) => {
      const index = declaration.indexOf(':');
      return [declaration.slice(0, index).trim(), declaration.slice(index + 1).trim()];
    });
}

function lengthInPixels(value: string): number | null {
  const match = /^(\d*\.?\d+)(px|rem|em)$/.exec(value);
  if (!match?.[1] || !match[2]) {
    return null;
  }
  const amount = Number(match[1]);
  return match[2] === 'px' ? amount : amount * ROOT_FONT_SIZE_PX;
}

// --- 1. Design tokens -------------------------------------------------------------------

const tokensCss = readFileSync(TOKENS_FILE, 'utf8');
const tokens = new Map<string, string>();
for (const match of withoutComments(tokensCss).matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) {
  if (match[1] && match[2]) {
    tokens.set(match[1], match[2].trim());
  }
}

const cssFiles = listFiles(ROOT).filter((file) => file.endsWith('.css'));
const COLOUR_LITERAL =
  /#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)\(|\b(?:white|black)\b/i;

for (const file of cssFiles) {
  const css = withoutComments(readFileSync(file, 'utf8'));
  for (const match of css.matchAll(/var\(\s*(--[\w-]+)/g)) {
    if (match[1] && !tokens.has(match[1])) {
      report(file, `unknown design token ${match[1]}`);
    }
  }
  if (file === TOKENS_FILE) {
    continue;
  }
  for (const rule of parseRules(css)) {
    for (const [property, value] of declarationsOf(rule)) {
      if (COLOUR_LITERAL.test(value)) {
        report(file, `${rule.selector} { ${property} } uses a colour literal; use a token`);
      }
    }
  }
}

// --- 3. and 4. Fixed widths and positioning -----------------------------------------------

for (const file of cssFiles) {
  const relative = path.relative(ROOT, file);
  for (const rule of parseRules(readFileSync(file, 'utf8'))) {
    for (const [property, value] of declarationsOf(rule)) {
      if (!rule.conditional && ['width', 'min-width', 'flex-basis', 'flex'].includes(property)) {
        const basis = property === 'flex' ? (value.split(/\s+/)[2] ?? '') : value;
        const pixels = lengthInPixels(basis);
        if (pixels !== null && pixels > MAX_FIXED_WIDTH_PX) {
          report(
            file,
            `${rule.selector} { ${property}: ${value} } exceeds ${String(MAX_FIXED_WIDTH_PX)}px ` +
              'outside a media query and would overflow a 320 px screen',
          );
        }
      }
      if (property === 'position' && (value === 'absolute' || value === 'fixed')) {
        if (!ALLOWED_POSITIONING.has(`${relative}: ${rule.selector}`)) {
          report(
            file,
            `${rule.selector} { position: ${value} } is not a reviewed use; lay controls out ` +
              'side by side instead of on top of each other',
          );
        }
      }
      if (property === 'white-space' && value === 'nowrap') {
        if (!ALLOWED_NOWRAP.has(`${relative}: ${rule.selector}`)) {
          report(file, `${rule.selector} { white-space: nowrap } is not a reviewed use`);
        }
      }
      if (property === 'overflow-wrap' || property === 'word-wrap') {
        const isGlobalDefault = file === GLOBAL_STYLES && rule.selector === 'body';
        if (!isGlobalDefault || value !== 'anywhere') {
          report(file, `${rule.selector} { ${property}: ${value} } overrides the global default`);
        }
      }
    }
  }
}

const bodyRules = parseRules(readFileSync(GLOBAL_STYLES, 'utf8')).filter(
  (rule) => rule.selector === 'body',
);
const wrapsAnywhere = bodyRules.some((rule) =>
  declarationsOf(rule).some(
    ([property, value]) => property === 'overflow-wrap' && value === 'anywhere',
  ),
);
if (!wrapsAnywhere) {
  report(
    GLOBAL_STYLES,
    'body must set overflow-wrap: anywhere so long words cannot widen the page',
  );
}

// --- 2. CSS Modules -------------------------------------------------------------------------

const sourceFiles = listFiles(ROOT).filter((file) => /\.tsx?$/.test(file));
const moduleImport = /import\s+(\w+)\s+from\s+'(\.[^']+\.module\.css)'/g;
const usages = new Map<string, { names: Set<string>; dynamic: boolean; literals: Set<string> }>();

for (const file of sourceFiles) {
  const source = readFileSync(file, 'utf8');
  for (const match of source.matchAll(moduleImport)) {
    const [, binding, specifier] = match;
    if (!binding || !specifier) {
      continue;
    }
    const stylesheet = path.resolve(path.dirname(file), specifier);
    const usage = usages.get(stylesheet) ?? {
      names: new Set<string>(),
      dynamic: false,
      literals: new Set<string>(),
    };
    for (const access of source.matchAll(new RegExp(`\\b${binding}\\.(\\w+)`, 'g'))) {
      if (access[1]) {
        usage.names.add(access[1]);
      }
    }
    if (new RegExp(`\\b${binding}\\[`).test(source)) {
      usage.dynamic = true;
      for (const literal of source.matchAll(/'([A-Za-z][\w-]*)'/g)) {
        if (literal[1]) {
          usage.literals.add(literal[1]);
        }
      }
    }
    usages.set(stylesheet, usage);
  }
}

for (const file of cssFiles.filter((css) => css.endsWith('.module.css'))) {
  const defined = new Set<string>();
  for (const rule of parseRules(readFileSync(file, 'utf8'))) {
    for (const match of rule.selector.matchAll(/\.([A-Za-z_][\w-]*)/g)) {
      if (match[1]) {
        defined.add(match[1]);
      }
    }
  }
  const usage = usages.get(file);
  if (!usage) {
    report(file, 'is not imported by any component');
    continue;
  }
  for (const name of usage.names) {
    if (!defined.has(name)) {
      report(file, `styles.${name} is used but no .${name} class is defined`);
    }
  }
  for (const name of defined) {
    const used = usage.names.has(name) || (usage.dynamic && usage.literals.has(name));
    if (!used) {
      report(file, `.${name} is defined but never used`);
    }
  }
}

// --- 5. Contrast ----------------------------------------------------------------------------

/** WCAG relative luminance of a `#rgb` or `#rrggbb` colour. */
function relativeLuminance(hex: string): number {
  const full = hex.length === 4 ? hex.replace(/[0-9a-f]/gi, (digit) => digit + digit) : hex;
  const channels = [full.slice(1, 3), full.slice(3, 5), full.slice(5, 7)];
  const [red = 0, green = 0, blue = 0] = channels.map((channel) => {
    const value = parseInt(channel, 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

const uniquePairs = new Map(CONTRAST_PAIRS.map((pair) => [`${pair[0]} on ${pair[1]}`, pair]));
const contrastLines: string[] = [];
for (const [foreground, background, minimum] of uniquePairs.values()) {
  const fg = tokens.get(`--color-${foreground}`);
  const bg = tokens.get(`--color-${background}`);
  if (
    !fg ||
    !bg ||
    !/^#[0-9a-f]{3}([0-9a-f]{3})?$/i.test(fg) ||
    !/^#[0-9a-f]{3}([0-9a-f]{3})?$/i.test(bg)
  ) {
    report(TOKENS_FILE, `contrast pair ${foreground} on ${background} needs two hex colour tokens`);
    continue;
  }
  const [first, second] = [relativeLuminance(fg), relativeLuminance(bg)];
  const ratio = (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
  contrastLines.push(
    `  ${foreground} on ${background}: ${ratio.toFixed(2)}:1 (minimum ${String(minimum)}:1)`,
  );
  if (ratio < minimum) {
    report(
      TOKENS_FILE,
      `${foreground} on ${background} has contrast ${ratio.toFixed(2)}:1, below ${String(minimum)}:1`,
    );
  }
}

// --- Result ---------------------------------------------------------------------------------

if (process.argv.includes('--verbose')) {
  console.log('Contrast of token pairs:');
  console.log(contrastLines.join('\n'));
}
if (errors.length > 0) {
  console.error(`Style check failed with ${String(errors.length)} problem(s):`);
  console.error(errors.map((error) => `  ${error}`).join('\n'));
  process.exitCode = 1;
} else {
  console.log(
    `Style check passed: ${String(cssFiles.length)} stylesheets, ${String(tokens.size)} tokens, ` +
      `${String(uniquePairs.size)} contrast pairs.`,
  );
}
