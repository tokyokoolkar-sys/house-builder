// v57 (SPEC v57 rule 13): a street in the hand, on the side of the lot under the pointer.
import { create } from 'zustand'
import { useHouse } from '../../core/store'
import { styleOf } from '../../core/streetStyle'
import type { HouseDoc, Lot, StreetSide, StreetStyle, Vec2 } from '../../core/types'

/** The side whose edge the point is nearest to, or farthest past. */
export function sideAt({ w, d }: Lot, { x, z }: Vec2): StreetSide {
  const [acrossX, acrossZ] = [Math.abs(x) - w / 2, Math.abs(z) - d / 2]
  if (acrossX > acrossZ) return x < 0 ? 'left' : 'right'
  return z < 0 ? 'top' : 'bottom'
}

/** The side that lights up; null for none, and at the one just clicked until the pointer has left it. */
export const useStreetHand = create<{ side: StreetSide | null }>()(() => ({ side: null }))

/** Whether that side has this very street, so that a click takes it away. */
export const hasStreet = ({ site: { context } }: HouseDoc, side: StreetSide, style: StreetStyle): boolean =>
  context !== undefined && context.streets.includes(side) && styleOf(context) === style

export const useTakesAway = (style: StreetStyle): boolean => {
  const side = useStreetHand((s) => s.side)
  return useHouse((s) => side !== null && hasStreet(s.doc, side, style))
}
