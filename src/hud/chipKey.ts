/**
 * The React key of a custom colour chip: its position as well as its colour, so two equal custom colours (a list may
 * hold one twice) are two keys, not a duplicate that React warns of and may mix up.
 */
export const customChipKey = (hex: string, index: number): string => `${hex}-${index}`
