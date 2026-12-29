// v57 (SPEC v57 rule 10): the names in the strip's head go to a group of its pictures, and the one whose pictures are in view is lit.
// Pure: px along the line.

/** How the line stands: how far it is scrolled, how much of it is seen, how long it is. */
export interface Scrolled {
  left: number
  width: number
  whole: number
}
export interface Spot {
  group: string
  middle: number
}

/**
 * Where on the line one looks: at its left end while it is not scrolled, at its right end once it cannot go further, and in
 * proportion between, so that the first and the last group are both reached, however short they are.
 */
const lookedAt = ({ left, width, whole }: Scrolled): number => (left * whole) / (whole - width)

/** The group one looks at; null where all of them are seen at once, or there are none. */
export function groupInView(spots: readonly Spot[], line: Scrolled): string | null {
  if (line.whole <= line.width || spots.length === 0) return null
  const at = lookedAt(line)
  return spots.reduce((near, spot) => (Math.abs(spot.middle - at) < Math.abs(near.middle - at) ? spot : near)).group
}

/** How far the line is scrolled for one to look at a group's first picture. */
export function leftForGroup(spots: readonly Spot[], group: string, { width, whole }: Scrolled): number {
  const spot = spots.find((one) => one.group === group)
  return spot && whole > width ? (spot.middle * (whole - width)) / whole : 0
}
