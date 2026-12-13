/**
 * The first `max` characters as a reader counts them: an emoji, a family emoji (several emoji joined) or an accented
 * letter each count as one. Cutting by code units could cut an emoji in half, leaving a broken character in the name.
 */
export function clipGraphemes(text: string, max: number): string {
  const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' })
  return Array.from(segmenter.segment(text), (part) => part.segment).slice(0, max).join('')
}
