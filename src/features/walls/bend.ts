// What dragging the bend handle means.
import { distance } from '../../core/geometry'
import type { Vec2, Wall } from '../../core/types'
import { formatMetres } from './label'
import { wallLeftNormal, wallLength } from './wallMath'

const BEND_STEP = 0.25

/** The pointer's distance from the chord's middle along the wall's left normal, seen from above, not stepped. */
function awayFrom(wall: Wall, point: Vec2): number {
  const normal = wallLeftNormal(wall)
  return (point.x - (wall.a.x + wall.b.x) / 2) * normal.x + (point.z - (wall.a.z + wall.b.z) / 2) * normal.z
}

/** v44: the bulge right under the pointer, off the steps (at most a half circle): what a smooth bend in reach is read against. */
export function bowUnder(wall: Wall, point: Vec2): number {
  const away = awayFrom(wall, point)
  return Math.sign(away) * Math.min(Math.abs(away), distance(wall.a, wall.b) / 2)
}

/** The bulge a drag asks for with the pointer over `point`, seen from above. */
export function bulgeUnder(wall: Wall, point: Vec2): number {
  const away = awayFrom(wall, point)
  // Close to the chord the wall is straight again.
  if (Math.abs(away) <= BEND_STEP / 2) return 0
  const snapped = Math.round(Math.abs(away) / BEND_STEP) * BEND_STEP
  // At most a half circle.
  return Math.sign(away) * Math.min(snapped, distance(wall.a, wall.b) / 2)
}

export const bendLabel = (wall: Wall): string =>
  `${formatMetres(wallLength(wall))} · bow ${formatMetres(Math.abs(wall.bulge))}`
