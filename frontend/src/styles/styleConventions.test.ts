// @vitest-environment node
/*
 * Static checks of the stylesheets, guarding the design conventions that a visual review
 * would otherwise have to catch: colours and type sizes come from the design tokens, nothing is
 * hidden by moving it off-screen, absolute positioning is never used to place controls (which
 * could make them overlap other content at some viewport widths), nothing stays in place over
 * scrolling content, and contrast is never reduced with opacity.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';

import { describe, expect, it } from 'vitest';

const SRC = join(import.meta.dirname, '..');

function stylesheets(dir: string = SRC): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      return stylesheets(path);
    }
    return entry.name.endsWith('.css') ? [path] : [];
  });
}

interface Rule {
  file: string;
  selector: string;
  body: string;
}

/** The innermost `selector { declarations }` blocks of every stylesheet, without comments. */
function rules(): Rule[] {
  return stylesheets().flatMap((path) => {
    const css = readFileSync(path, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    return [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((match) => ({
      file: relative(SRC, path),
      selector: (match[1] ?? '').trim(),
      body: match[2] ?? '',
    }));
  });
}

const ALL_RULES = rules();
const COMPONENT_RULES = ALL_RULES.filter((rule) => !rule.file.endsWith('tokens.css'));

function describeRule({ file, selector }: Rule): string {
  return `${file}: ${selector}`;
}

describe('stylesheet conventions', () => {
  it('finds the stylesheets', () => {
    expect(stylesheets().length).toBeGreaterThan(30);
  });

  it('takes every colour from the design tokens', () => {
    // Hex, rgb() and hsl() literals belong in tokens.css (`%23` in data URIs is not a colour).
    const offenders = COMPONENT_RULES.filter((rule) =>
      /(?<![%\w])#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?)\(/i.test(rule.body),
    );
    expect(offenders.map(describeRule)).toEqual([]);
  });

  it('takes every font size from the type scale', () => {
    const offenders = COMPONENT_RULES.filter((rule) =>
      [...rule.body.matchAll(/font-size:\s*([^;]+)/g)].some(
        ([, value]) => !/^var\(--font-size-[a-z0-9]+\)$|^inherit$/.test((value ?? '').trim()),
      ),
    );
    expect(offenders.map(describeRule)).toEqual([]);
  });

  it('never hides content by moving it off-screen', () => {
    const offenders = ALL_RULES.filter((rule) =>
      /translate[XY]?\(\s*-|(?:left|top|text-indent):\s*-\d{3,}/.test(rule.body),
    );
    expect(offenders.map(describeRule)).toEqual([]);
  });

  it('uses absolute positioning only for hidden text and stretched click targets', () => {
    const offenders = ALL_RULES.filter((rule) => {
      if (!/position:\s*(?:absolute|fixed)/.test(rule.body)) {
        return false;
      }
      const isVisuallyHidden = /clip-path:\s*inset\(50%\)/.test(rule.body);
      // A transparent pseudo-element covering its card, which enlarges the link's click area.
      const isStretchedTarget = rule.selector.endsWith('::after') && /inset:\s*0/.test(rule.body);
      return !isVisuallyHidden && !isStretchedTarget;
    });
    expect(offenders.map(describeRule)).toEqual([]);
  });

  it('keeps everything in the flow of the page (nothing sticky or fixed over the content)', () => {
    // A sticky header covered the job overview once the page scrolled to an invalid field
    // (external evaluation M6-04).
    const offenders = ALL_RULES.filter((rule) => /position:\s*(?:sticky|fixed)/.test(rule.body));
    expect(offenders.map(describeRule)).toEqual([]);
  });

  it('never reduces contrast with opacity', () => {
    // Opacity blends text into its background: the unavailable pagination step measured 3.61:1
    // (external evaluation M6-07). Muted states use token colours with tested contrast instead.
    const offenders = ALL_RULES.filter((rule) =>
      [...rule.body.matchAll(/(?:^|[;\s])opacity:\s*([^;]+)/g)].some(
        ([, value]) => Number.parseFloat(value ?? '1') < 1,
      ),
    );
    expect(offenders.map(describeRule)).toEqual([]);
  });

  it('keeps !important for the reduced-motion preference only', () => {
    const offenders = ALL_RULES.filter(
      (rule) => rule.body.includes('!important') && !rule.file.endsWith('global.css'),
    );
    expect(offenders.map(describeRule)).toEqual([]);
  });
});
