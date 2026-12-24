/**
 * Shortens text to at most `maxLength` characters, cutting at a word boundary where possible
 * and adding an ellipsis. Whitespace runs (including line breaks) become single spaces.
 */
export function excerpt(text: string, maxLength: number): string {
  const normalized = text.replace(/\s+/g, ' ').trim();
  const characters = Array.from(normalized);
  if (characters.length <= maxLength) {
    return normalized;
  }
  const cut = characters.slice(0, maxLength).join('');
  const lastSpace = cut.lastIndexOf(' ');
  const shortened = lastSpace > maxLength * 0.6 ? cut.slice(0, lastSpace) : cut;
  return `${shortened.replace(/[\s.,;:!?-]+$/, '')}…`;
}
