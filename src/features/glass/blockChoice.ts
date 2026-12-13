// v24 (SPEC v24 G2): the Square and Rectangular choice of a glass block, and the millimetre readings the card shows.
// Kept apart from GlassControls.tsx so that file exports components only.
import { GLASS_BLOCK_MAX, GLASS_BLOCK_MIN } from '../../core/constants'
import type { Glass } from '../../core/types'

/** the joint a rectangular block starts with: 6 mm, as the Optical Glass House's section C */
export const DEFAULT_JOINT = 0.006

/** metres from a millimetre reading, rounded to a micrometre as every glass size is */
export const metresOf = (mm: number) => Number((mm / 1000).toFixed(6))
/** a size already in metres, rounded to a micrometre */
const roundMetres = (metres: number) => Number(metres.toFixed(6))
const withinBlockLimits = (metres: number) => Math.min(GLASS_BLOCK_MAX, Math.max(GLASS_BLOCK_MIN, metres))

/** Rectangular: a square block of the glass's size, held to the block limits, with the default joint */
export function rectangularOf(glass: Glass): Glass {
  const side = roundMetres(withinBlockLimits(glass.size))
  return { ...glass, block: { w: side, h: side, joint: DEFAULT_JOINT } }
}

/** Square: the glass without its block; its size is what draws again */
export function squareOf(glass: Glass): Glass {
  const square = { ...glass }
  delete square.block
  return square
}
