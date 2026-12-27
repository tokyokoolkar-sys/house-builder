// v55 (SPEC v55 rules 17 and 18): the four styles in metres. A stair's side gives a style a band of its width, and all that
// stands there keeps within it: on a narrow stair the band shrinks until 0.51 m is left for the walker.
import type { StairStyle } from '../../core/types'

/** what a stair leaves the walker between its two sides */
const WALKWAY = 0.51

interface Section {
  width: number
  height: number
  /** the radius of its upper and of its lower edges */
  top: number
  bottom: number
}

export interface StyleSizes {
  style: StairStyle
  /** the width at a stair's side the rail and all under it stand in; its middle line is the rail's */
  band: number
  /** a step's board, and how far its rounded front stands out */
  thick: number
  nose: number
  rail: Section
  /** the square post of White classic and Steel and wood; what its foot and its cap stand out on every side */
  post?: { size: number; foot: number; footHeight: number; cap: number; capHeight: number; point: number }
  /** the bars between posts, and how far apart at most their middles stand on a flight */
  bar?: { size: number; round: boolean; pitch: number }
  /** Glass: the pane */
  pane?: number
  /** Plaster: the wall under the wooden top */
  wall?: number
  /** how far from the edge of a hole its railing's middle stands, on the floor */
  back: number
}

const WANTED: Record<StairStyle, StyleSizes> = {
  classic: {
    style: 'classic',
    band: 0.11,
    thick: 0.035,
    nose: 0.025,
    rail: { width: 0.06, height: 0.05, top: 0.02, bottom: 0.01 },
    post: { size: 0.09, foot: 0.007, footHeight: 0.1, cap: 0.01, capHeight: 0.022, point: 0.03 },
    bar: { size: 0.041, round: false, pitch: 0.15 },
    back: 0.02,
  },
  steelWood: {
    style: 'steelWood',
    band: 0.064,
    thick: 0.05,
    nose: 0.025,
    rail: { width: 0.045, height: 0.045, top: 0.014, bottom: 0.006 },
    post: { size: 0.04, foot: 0.01, footHeight: 0.008, cap: 0, capHeight: 0, point: 0 },
    bar: { size: 0.014, round: true, pitch: 0.105 },
    back: 0.012,
  },
  glass: {
    style: 'glass',
    band: 0.05,
    thick: 0.035,
    nose: 0.025,
    rail: { width: 0.05, height: 0.04, top: 0.014, bottom: 0.008 },
    pane: 0.012,
    back: 0.03,
  },
  plaster: {
    style: 'plaster',
    band: 0.13,
    thick: 0.035,
    nose: 0.025,
    rail: { width: 0.13, height: 0.035, top: 0.01, bottom: 0.006 },
    wall: 0.1,
    back: 0.03,
  },
}

/** A style as it stands at the side of a stair this wide; without a width, as it stands anywhere else. */
export function sizesOf(style: StairStyle, width = Infinity): StyleSizes {
  const wanted = WANTED[style]
  // To a tenth of a millimetre, so the same width gives the same number whatever it was worked out from.
  const band = Math.min(wanted.band, Math.round(((width - WALKWAY) / 2) * 1e4) / 1e4)
  if (band === wanted.band) return wanted
  const slim = band / wanted.band
  const { post, bar, wall, rail } = wanted
  return {
    ...wanted,
    band,
    rail: { ...rail, width: Math.min(rail.width, band) },
    // A cap must still stand out over its post; a slim steel post only gives up its foot.
    ...(post && { post: post.cap ? { ...post, size: post.size * slim, foot: post.foot * slim, cap: post.cap * slim } : { ...post, size: Math.min(post.size, band), foot: Math.min(post.foot, Math.max(0, (band - post.size) / 2)) } }),
    ...(bar && { bar: { ...bar, size: Math.min(bar.size, band) } }),
    ...(wall && { wall: wall * slim }),
  }
}

/** from the walking surface to the underside of a landing (its top and its block), as headroom is measured (stairFit) */
export const LANDING_DEEP = 0.24

/** How deep a flight is under the line over its steps' fronts, measured straight down: a landing's depth, and more under steep steps. */
export const flightDeep = (rise: number, thick: number): number => Math.max(LANDING_DEEP, rise + thick + 0.015)
