import { describe, expect, it } from "vitest";
import globalCss from "./global.css?raw";
import tokensCss from "./tokens.css?raw";
import uiCss from "./ui.module.css?raw";

function parseTokens(css: string): Record<string, string> {
  const tokens: Record<string, string> = {};
  const matches = css.matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/gi);
  for (const match of matches) {
    const key = match[1];
    const value = match[2];
    if (key && value) {
      tokens[key] = value.trim();
    }
  }
  return tokens;
}

function relativeLuminance(hex: string): number {
  const clean = hex.replace("#", "");
  const r = Number.parseInt(clean.slice(0, 2), 16) / 255;
  const g = Number.parseInt(clean.slice(2, 4), 16) / 255;
  const b = Number.parseInt(clean.slice(4, 6), 16) / 255;

  const toLinear = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

function contrastRatio(hexA: string, hexB: string): number {
  const lumA = relativeLuminance(hexA);
  const lumB = relativeLuminance(hexB);
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return (lighter + 0.05) / (darker + 0.05);
}

describe("design system tokens, WCAG contrast, and responsive global styles", () => {
  it("hides unfocused skip-link via opacity within viewport bounds instead of offscreen left", () => {
    expect(globalCss).not.toMatch(/left:\s*-/);

    const skipLinkRule = globalCss.match(/\.skip-link\s*\{([^}]*)\}/);
    expect(skipLinkRule).not.toBeNull();
    expect(skipLinkRule?.[1]).toContain("opacity: 0");
    expect(skipLinkRule?.[1]).toContain("left: 0.75rem");

    const focusRule = globalCss.match(/\.skip-link:focus[^{]*\{([^}]*)\}/);
    expect(focusRule).not.toBeNull();
    expect(focusRule?.[1]).toContain("opacity: 1");
    expect(focusRule?.[1]).toContain("max-width: calc(100vw - 1.5rem)");
  });

  it("enforces focus-visible indicators across interactive controls and respects reduced motion", () => {
    expect(globalCss).toContain("box-sizing: border-box");
    expect(globalCss).toContain("h4,");
    expect(globalCss).toContain("overflow-x: clip");
    expect(globalCss).toContain("a:focus-visible");
    expect(globalCss).toContain("button:focus-visible");
    expect(globalCss).toContain("input:focus-visible");
    expect(globalCss).toContain("select:focus-visible");
    expect(globalCss).toContain("textarea:focus-visible");
    expect(globalCss).toContain("[tabindex]:focus-visible");
    expect(globalCss).toContain("@media (prefers-reduced-motion: reduce)");

    expect(uiCss).toContain("min-height: 2.75rem");
    expect(uiCss).toContain("grid-template-columns: minmax(0, 1fr)");
    expect(uiCss).toContain("@media (min-width: 480px)");
  });

  it("satisfies WCAG 2.1 AA text contrast (>= 4.5:1) and UI border contrast (>= 3.0:1)", () => {
    const tokens = parseTokens(tokensCss);

    const textPairs: Array<[string, string]> = [
      ["--color-text-primary", "--color-bg-surface"],
      ["--color-text-secondary", "--color-bg-surface"],
      ["--color-text-muted", "--color-bg-surface"],
      ["--color-text-muted", "--color-bg-page"],
      ["--color-accent-contrast", "--color-accent"],
      ["--color-accent-contrast", "--color-accent-hover"],
      ["--color-accent", "--color-accent-soft"],
      ["--color-accent-hover", "--color-accent-soft"],
      ["--color-success-text", "--color-success-bg"],
      ["--color-warning-text", "--color-warning-bg"],
      ["--color-warning-text", "--color-warning-hover-bg"],
      ["--color-error-text", "--color-error-bg"],
      ["--color-info-text", "--color-info-bg"],
      ["--color-neutral-text", "--color-neutral-bg"],
    ];

    for (const [fgKey, bgKey] of textPairs) {
      const fg = tokens[fgKey];
      const bg = tokens[bgKey];
      expect(fg, `missing token ${fgKey}`).toBeDefined();
      expect(bg, `missing token ${bgKey}`).toBeDefined();
      expect(
        contrastRatio(fg!, bg!),
        `${fgKey} (${fg}) on ${bgKey} (${bg}) must be >= 4.5`,
      ).toBeGreaterThanOrEqual(4.5);
    }

    const inputBorder = tokens["--color-border-input"]!;
    const surfaceBg = tokens["--color-bg-surface"]!;
    expect(
      contrastRatio(inputBorder, surfaceBg),
      `input border ${inputBorder} on ${surfaceBg} must be >= 3.0`,
    ).toBeGreaterThanOrEqual(3.0);
  });
});
