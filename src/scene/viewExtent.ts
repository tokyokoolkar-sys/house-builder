// v23 (SPEC v23 S3): how much ground the cameras may take in. A lot standing alone is its own box, as before; with a
// street around it, the street's extent, so the neighbours and roads can be seen. Only the extent is worked out here,
// never the street itself, so the cameras stay cheap.
import { lotHalf, lotOf, type HasLot } from '../core/lot'
import type { Site } from '../core/types'
import { contextExtent, type Box } from '../features/site/street'

/** Anything with a lot, and the site when there is one (older tests pass a bare `{ lot }`). */
export type HasExtent = HasLot & { site?: Partial<Site> }

/** Whether the house stands in a street. */
export const hasContext = (doc: HasExtent): boolean => doc.site?.context !== undefined

/** The ground the cameras keep to: the lot's box without a context, the context's extent with one. */
export function viewExtent(doc: HasExtent): Box {
  if (hasContext(doc)) return contextExtent(lotOf(doc))
  const half = lotHalf(doc)
  return { minX: -half.x, maxX: half.x, minZ: -half.z, maxZ: half.z }
}

/** The extent's longer side, metres. */
export function extentSpan(doc: HasExtent): number {
  const box = viewExtent(doc)
  return Math.max(box.maxX - box.minX, box.maxZ - box.minZ)
}
