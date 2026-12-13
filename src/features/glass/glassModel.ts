// The glass an opening or a railing has (SPEC v21 rule 3), as the cards and the edits read it. Pure.
import { DEFAULT_GLASS } from '../../core/constants'
import type { Glass } from '../../core/types'

/** An opening's or a railing's glass: its own, or the default when it has none (an absent field reads as the default). */
export const glassOfItem = (item: { glass?: Glass }): Glass => item.glass ?? DEFAULT_GLASS

/** v24: a glass with no block and one with a block differ; two blocks are the same when all three numbers are. */
const sameBlock = (a: Glass['block'], b: Glass['block']): boolean =>
  a === undefined || b === undefined ? a === b : a.w === b.w && a.h === b.h && a.joint === b.joint

export const sameGlass = (a: Glass, b: Glass): boolean =>
  a.pattern === b.pattern && a.size === b.size && a.tint === b.tint && a.roughness === b.roughness && sameBlock(a.block, b.block)
