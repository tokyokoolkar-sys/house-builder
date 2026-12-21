// A roof in another style, its default finishes swapped with it: pure, for the roof card and the follower settle alike.
import { ROOF_PITCH_MAX } from '../../core/constants'
import { DEFAULT_FINISH, NATURAL, withKind } from '../../core/finishes'
import type { RoofShape, RoofStyle } from '../../core/types'
import { sameFinish } from '../catalog/catalogRules'
import { asMansard } from './mansard'

/**
 * The roof in another style. Finishes still at the old style's defaults take the new style's (a flat
 * roof's membrane and dark edge, a pitched roof's shingle and chalk ends), as v1–v5 drew them; chosen
 * finishes stay, except that membrane, a flat roof's own kind, becomes shingle on a pitched roof.
 */
export function restyled(roof: RoofShape, style: RoofStyle): RoofShape {
  const wasFlat = roof.style === 'flat'
  const flat = style === 'flat'
  let slopes = sameFinish(roof.slopes, DEFAULT_FINISH.slopes(wasFlat)) ? DEFAULT_FINISH.slopes(flat) : roof.slopes
  if (!flat && slopes.kind === 'membrane') slopes = withKind(slopes, 'shingle', NATURAL.roof)
  const ends = sameFinish(roof.ends, DEFAULT_FINISH.ends(wasFlat)) ? DEFAULT_FINISH.ends(flat) : roof.ends
  // A cone has one overhang, so every edge takes the largest; its one pitch is slope A's, and B follows.
  const overhangs = style === 'cone' ? roof.overhangs.map(() => Math.max(...roof.overhangs)) : roof.overhangs
  const next: RoofShape = { ...roof, style, slopes, ends, overhangs, pitchDegB: style === 'cone' ? roof.pitchDeg : roof.pitchDegB }
  if (style === 'mansard' && roof.style !== 'mansard') return asMansard(next)
  if (style !== 'mansard' && roof.style === 'mansard') return fromMansard(next)
  return next
}

/** v17: a mansard turned into another style: its break and upper pitch go, and its lower pitch comes into the usual range. */
function fromMansard(roof: RoofShape): RoofShape {
  const rest = { ...roof }
  delete rest.breakHeight
  delete rest.pitchDegUpper
  const pitchDeg = Math.min(roof.pitchDeg, ROOF_PITCH_MAX)
  return { ...rest, pitchDeg, pitchDegB: Math.min(roof.pitchDegB, ROOF_PITCH_MAX) }
}
