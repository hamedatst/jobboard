// @vitest-environment node
/*
 * jsdom computes no layout, so the stylesheet itself is checked: the password toggle must sit
 * beside the input (a flex row), never on top of it, so that neither covers the other at any
 * viewport width (criterion M5-24).
 */
import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

const css = readFileSync(new URL('./Field.module.css', import.meta.url), 'utf8');
const tokens = readFileSync(new URL('../../styles/tokens.css', import.meta.url), 'utf8');

/** The declarations of a top-level rule, e.g. `rule('.inputAction')`. */
function rule(selector: string): string {
  const escaped = selector.replace(/[.>]/g, (character) => `\\${character}`);
  const match = new RegExp(`(?:^|\\n)${escaped}\\s*\\{([^}]*)\\}`).exec(css);
  if (!match?.[1]) {
    throw new Error(`Rule ${selector} not found`);
  }
  return match[1];
}

describe('field styles', () => {
  it('lay the password toggle out beside the input, not over it', () => {
    expect(rule('.controlWithAction')).toMatch(/display:\s*flex/);
    expect(rule('.controlWithAction > .input')).toMatch(/min-width:\s*0/);
    expect(rule('.inputAction')).not.toMatch(/position:\s*(absolute|fixed)/);
    expect(rule('.inputAction')).toMatch(/flex:\s*none/);
    expect(css).not.toMatch(/inputWithAction/);
  });

  it('give the toggle a target of at least 44 by 44 CSS pixels', () => {
    expect(tokens).toMatch(/--control-height:\s*2\.75rem;/);
    expect(rule('.inputAction')).toMatch(/min-height:\s*var\(--control-height\)/);
    expect(rule('.inputAction')).toMatch(/min-width:\s*var\(--control-height\)/);
  });
});
