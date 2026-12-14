import { describe, expect, it } from "vitest";
import globalCss from "./global.css?raw";

describe("global stylesheet responsive and skip-link rules", () => {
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
});
