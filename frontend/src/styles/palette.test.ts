import { readFileSync } from 'node:fs'
import { URL as FileURL } from 'node:url'
import { expect, it } from 'vitest'

// WCAG relative luminance, calculated from the actual stylesheet tokens.
const css = readFileSync(new FileURL('./base.css', import.meta.url), 'utf8')

function luminance(token: string) {
  const hex = new RegExp(`--${token}:\\s*#([a-f0-9]{6})\\b`, 'i').exec(css)?.[1]
  if (!hex) throw new Error(`Missing color token: ${token}`)
  const [r, g, b] = [0, 2, 4].map((offset) => {
    const channel = parseInt(hex.slice(offset, offset + 2), 16) / 255
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

it('keeps text and control colors above their WCAG contrast thresholds', () => {
  const pairs: [string, string, number][] = [
    ['ink', 'paper', 4.5],
    ['ink', 'surface', 4.5],
    ['muted', 'paper', 4.5],
    ['muted', 'surface', 4.5],
    ['forest', 'surface', 4.5],
    ['forest', 'tint', 4.5],
    ['surface', 'forest-hover', 4.5],
    ['accent', 'forest-hover', 4.5],
    ['review', 'review-bg', 4.5],
    ['error', 'error-bg', 4.5],
    ['closed', 'closed-bg', 4.5],
    ['control', 'surface', 3],
    ['control', 'paper', 3],
    ['focus', 'paper', 3],
    ['focus', 'surface', 3],
  ]
  for (const [front, back, minimum] of pairs) {
    const a = luminance(front),
      b = luminance(back)
    expect(
      (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05),
      `${front} / ${back}`,
    ).toBeGreaterThanOrEqual(minimum)
  }
})
