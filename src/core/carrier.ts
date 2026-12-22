import { isFlat, leanOf } from '../features/shapes/flat'
import type { FreeShape, Id } from './types'

export interface Carrier {
  kind: 'wall' | 'floor' | 'roof'
  id: Id
}

/**
 * What a shape goes with: the wall it hangs on (v10), or the drawn floor or roof the knife made it on (v50); null for a
 * free one. A shape is hidden, locked, repeated and deleted with it.
 */
export const carrierOf = ({ attach, host }: Pick<FreeShape, 'attach' | 'host'>): Carrier | null => (attach ? { kind: 'wall', id: attach.wallId } : (host ?? null))

/**
 * The shape belonging to no floor or roof, nor going right through one, standing as it stood; it is changed in place. One
 * that goes on through a ceiling, or through a cone, ends level there, and says so still.
 */
export function letGoOfHost(shape: FreeShape): FreeShape {
  if (shape.host && !isFlat(shape) && leanOf(shape) === 'upright') shape.lean = 'upright'
  delete shape.host
  if (shape.through !== 'ceiling' && shape.tip === undefined) delete shape.through
  return shape
}
