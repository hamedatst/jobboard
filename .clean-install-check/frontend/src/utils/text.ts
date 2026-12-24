/**
 * Number of characters in `text` as the backend counts them (Unicode code
 * points), so that e.g. an emoji counts as one character, not two.
 */
export function countCharacters(text: string): number {
  return Array.from(text).length;
}

/** `text` with runs of whitespace collapsed to single spaces. */
export function collapseWhitespace(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

/**
 * The beginning of `text` (whitespace collapsed), cut at a word boundary to at
 * most `maxLength` characters and marked with an ellipsis when shortened.
 */
export function excerpt(text: string, maxLength: number): string {
  const characters = Array.from(collapseWhitespace(text));
  if (characters.length <= maxLength) {
    return characters.join('');
  }
  const cut = characters.slice(0, maxLength).join('');
  const lastSpace = cut.lastIndexOf(' ');
  const shortened = lastSpace > maxLength / 2 ? cut.slice(0, lastSpace) : cut;
  return `${shortened.replace(/[\s.,;:!?-]+$/, '')}…`;
}

/** At most the first `maxLength` characters (code points) of `text`. */
export function truncate(text: string, maxLength: number): string {
  const characters = Array.from(text);
  return characters.length <= maxLength ? text : characters.slice(0, maxLength).join('');
}
