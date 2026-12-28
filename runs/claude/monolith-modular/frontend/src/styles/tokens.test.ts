import { describe, expect, it } from 'vitest';

import { contrastRatio, customProperties, resolveProperty } from '../test/contrast';
import tokensCss from './tokens.css?raw';

const tokens = customProperties(tokensCss);

function color(name: string): string {
  return resolveProperty(tokens, name);
}

/** WCAG 2.2 AA: 4.5:1 for text (1.4.3), 3:1 for control boundaries and focus indicators (1.4.11). */
const TEXT = 4.5;
const NON_TEXT = 3;

const BACKGROUNDS = ['--color-page', '--color-surface', '--color-surface-accent'];

/** [foreground, background, required ratio, where the pair is used] */
const PAIRS: [string, string, number, string][] = [
  ...BACKGROUNDS.flatMap((background): [string, string, number, string][] => [
    ['--color-text', background, TEXT, 'body text'],
    ['--color-text-muted', background, TEXT, 'secondary text'],
    ['--color-link', background, TEXT, 'links'],
    ['--color-link-hover', background, TEXT, 'hovered links'],
    ['--color-primary-hover', background, TEXT, 'hovered navigation and buttons'],
    ['--color-danger', background, TEXT, 'field errors and status values'],
    ['--color-success', background, TEXT, 'status values'],
    ['--color-info', background, TEXT, 'status values'],
    ['--color-border-strong', background, NON_TEXT, 'form control borders'],
    ['--color-focus-ring', background, NON_TEXT, 'focus indicator'],
  ]),
  ['--color-on-primary', '--color-primary', TEXT, 'primary buttons, current page'],
  ['--color-on-primary', '--color-primary-hover', TEXT, 'hovered primary buttons'],
  ['--color-badge-text', '--color-badge-surface', TEXT, 'role badge, info status badge'],
  ['--color-text-muted', '--color-page', TEXT, 'neutral status badge'],
  ['--color-danger', '--color-danger-surface', TEXT, 'error alerts, danger badge'],
  ['--color-success', '--color-success-surface', TEXT, 'success alerts, success badge'],
  ['--color-info', '--color-info-surface', TEXT, 'info alerts'],
  ['--color-text', '--color-danger-surface', TEXT, 'error alert text'],
  ['--color-text', '--color-success-surface', TEXT, 'success alert text'],
  ['--color-text', '--color-info-surface', TEXT, 'info alert text'],
];

describe('design token colors', () => {
  it.each(PAIRS)('%s on %s reaches %d:1 (%s)', (foreground, background, required) => {
    expect(contrastRatio(color(foreground), color(background))).toBeGreaterThanOrEqual(required);
  });

  it('resolves every semantic color to a palette value', () => {
    const semantic = [...tokens.keys()].filter(
      (name) => name.startsWith('--color-') && name !== '--color-hover-overlay',
    );
    expect(semantic.length).toBeGreaterThan(20);
    for (const name of semantic) {
      expect(color(name)).toMatch(/^#[0-9a-f]{6}$/i);
    }
  });
});

describe('contrast helpers', () => {
  it('computes WCAG contrast ratios', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 5);
    expect(contrastRatio('#ffffff', '#ffffff')).toBe(1);
    // A known pair: #767676 on white is the lightest gray that reaches 4.5:1.
    expect(contrastRatio('#767676', '#ffffff')).toBeCloseTo(4.54, 2);
  });

  it('resolves nested references and rejects unknown ones', () => {
    const properties = customProperties(':root { --a: #123456; --b: var(--a); --c: var(--b); }');
    expect(resolveProperty(properties, '--c')).toBe('#123456');
    expect(() => resolveProperty(properties, '--missing')).toThrow('Unknown custom property');
  });
});
