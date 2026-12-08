// The level card's "Slab edge" row (SPEC v8.1 Q5). Filled by the slab-edge builder.
import type { Id } from '../../core/types'

/** Nothing for the ground level, which stands on no slab. */
export function SlabEdgeRow({ levelId }: { levelId: Id }) {
  void levelId
  return null
}
