// v53 (SPEC v53 rules 14 and 22): how a run of a street is cut into the lots of its houses.

/** a kind of street's lots: the narrowest and widest it wants, and about how wide they mostly are */
export interface Lots {
  least: number
  most: number
  about: readonly [number, number]
  /** how far a lot may be from the mean of its run */
  spread: number
}

/** The widths of the lots that fill a run exactly, end to end; narrower than `least` only where the run leaves no choice. */
export function lotWidths(run: number, random: () => number, { least, most, about, spread }: Lots): number[] {
  const fewest = Math.ceil(run / most - 1e-9)
  const many = Math.max(fewest, Math.floor(run / least + 1e-9))
  const count = Math.min(many, Math.max(fewest, Math.round(run / (about[0] + random() * (about[1] - about[0])))))
  const mean = run / count
  // each its own way off the mean, together back on it, and none past the narrowest or the widest
  const ways = Array.from({ length: count }, random)
  const middle = ways.reduce((sum, v) => sum + v, 0) / count
  const farthest = Math.max(1e-9, ...ways.map((v) => Math.abs(v - middle)))
  const reach = Math.max(0, Math.min(spread, mean - least, most - mean))
  return ways.map((v) => mean + ((v - middle) / farthest) * reach)
}
