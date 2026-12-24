// @vitest-environment node
/* Verifies WCAG 2.2 contrast ratios of the colour pairs used by the components. */
import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

const css = readFileSync(new URL('./tokens.css', import.meta.url), 'utf8');

function token(name: string): string {
  const match = new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})\\s*;`).exec(css);
  if (!match?.[1]) {
    throw new Error(`Colour token --${name} not found`);
  }
  return match[1];
}

function relativeLuminance(hex: string): number {
  const channels = [1, 3, 5].map((index) => parseInt(hex.slice(index, index + 2), 16) / 255);
  const [r = 0, g = 0, b = 0] = channels.map((c) =>
    c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4,
  );
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(foreground: string, background: string): number {
  const [lighter, darker] = [
    relativeLuminance(token(foreground)),
    relativeLuminance(token(background)),
  ].sort((a, b) => b - a) as [number, number];
  return (lighter + 0.05) / (darker + 0.05);
}

const TEXT_PAIRS: [string, string][] = [
  ['color-text', 'color-bg'],
  ['color-text', 'color-surface'],
  ['color-text', 'color-surface-muted'],
  ['color-text-muted', 'color-bg'],
  ['color-text-muted', 'color-surface'],
  // Also the unavailable "Previous"/"Next" steps of the pagination (no opacity applied).
  ['color-text-muted', 'color-surface-muted'],
  ['color-primary', 'color-surface'],
  ['color-primary', 'color-bg'],
  ['color-primary-hover', 'color-surface'],
  ['color-primary-contrast', 'color-primary'],
  ['color-primary-contrast', 'color-primary-hover'],
  ['color-primary', 'color-primary-soft'],
  ['color-success-text', 'color-success-bg'],
  ['color-warning-text', 'color-warning-bg'],
  ['color-danger-text', 'color-danger-bg'],
  ['color-info-text', 'color-info-bg'],
  ['color-neutral-text', 'color-neutral-bg'],
  // Forms and account pages: field errors, selected role cards and role badges.
  ['color-danger-text', 'color-surface'],
  ['color-text', 'color-primary-soft'],
  ['color-text-muted', 'color-primary-soft'],
  ['color-primary-hover', 'color-primary-soft'],
  // Saved-change confirmations on cards, text in the close-job confirmation, hover states.
  ['color-success-text', 'color-surface'],
  ['color-text', 'color-warning-bg'],
  ['color-primary-hover', 'color-surface-muted'],
  ['color-primary-hover', 'color-bg'],
];

const NON_TEXT_PAIRS: [string, string][] = [
  ['color-focus', 'color-surface'],
  ['color-focus', 'color-bg'],
  // Borders of inputs, secondary buttons, pagination links and radio cards.
  ['color-border-strong', 'color-surface'],
  ['color-border-strong', 'color-bg'],
  ['color-border-strong', 'color-surface-muted'],
  ['color-danger-text', 'color-surface'],
  ['color-primary', 'color-surface'],
  ['color-focus', 'color-primary-soft'],
];

describe('design token contrast', () => {
  it.each(TEXT_PAIRS)('%s on %s meets WCAG AA for text (4.5:1)', (foreground, background) => {
    expect(contrast(foreground, background)).toBeGreaterThanOrEqual(4.5);
  });

  it.each(NON_TEXT_PAIRS)(
    '%s on %s meets WCAG AA for UI components (3:1)',
    (foreground, background) => {
      expect(contrast(foreground, background)).toBeGreaterThanOrEqual(3);
    },
  );
});
