import { expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const stylesheet = readFileSync(new URL('./styles.css', import.meta.url), 'utf8');

function luminance(token) {
  const match = stylesheet.match(new RegExp('--' + token + ': #([0-9a-f]{6});'));
  if (!match) throw new Error('Missing palette token ' + token);
  const channel = (offset) => {
    const srgb = parseInt(match[1].slice(offset, offset + 2), 16) / 255;
    return srgb <= .04045 ? srgb / 12.92 : ((srgb + .055) / 1.055) ** 2.4;
  };
  return .2126 * channel(0) + .7152 * channel(2) + .0722 * channel(4);
}

it('keeps foregrounds, state labels and control outlines distinguishable on their surfaces', () => {
  const pairs = [
    ['ink', 'paper', 4.5], ['ink', 'canvas', 4.5], ['muted', 'paper', 4.5], ['muted', 'canvas', 4.5],
    ['accent', 'paper', 4.5], ['accent', 'canvas', 4.5], ['accent', 'tint', 4.5], ['paper', 'deep', 4.5],
    ['deep', 'gold', 4.5], ['deep', 'tint', 4.5], ['submitted', 'submitted-tint', 4.5],
    ['closed', 'closed-tint', 4.5], ['danger', 'danger-tint', 4.5],
    ['focus', 'paper', 3], ['focus', 'canvas', 3], ['control', 'paper', 3], ['control', 'canvas', 3],
  ];
  for (const [foreground, background, minimum] of pairs) {
    const a = luminance(foreground);
    const b = luminance(background);
    expect((Math.max(a, b) + .05) / (Math.min(a, b) + .05), foreground + ' on ' + background)
      .toBeGreaterThanOrEqual(minimum);
  }
});
