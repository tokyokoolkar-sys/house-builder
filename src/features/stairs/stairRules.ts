// The stair rules that need no three.js: where a stair may stand, and what the tool and cards turn input into.
import { LOT_HALF, STAIR_WIDTH_MAX, STAIR_WIDTH_MIN } from '../../core/constants'
import { wallReach } from '../../core/wallFaces'
import { segmentsIntersect } from '../../core/geometry'
import { stairClimb } from '../../core/levels'
import { clampToLot, shapeStep, snapToGrid } from '../../core/snap'
import { stairFootprint, stairLength } from '../../core/stairs'
import type { HouseDoc, Id, Stair, Vec2 } from '../../core/types'
import { objectSnapAllowed } from '../snapping'
import { wallPolyline } from '../walls'
import { fitStair } from './fit'

export const STAIR_REFUSED = 'The stair would cross a wall or leave the lot'

const STAIR_WIDTH_STEP = 0.05
/** a wall may reach this far into the footprint, so one that only touches it does not count */
const TOUCH_SLACK = 0.01
const EPSILON = 1e-9

interface Box {
  minX: number
  maxX: number
  minZ: number
  maxZ: number
}

const inside = (p: Vec2, box: Box) => p.x >= box.minX && p.x <= box.maxX && p.z >= box.minZ && p.z <= box.maxZ

const distanceToBox = (p: Vec2, box: Box) =>
  Math.hypot(Math.max(box.minX - p.x, 0, p.x - box.maxX), Math.max(box.minZ - p.z, 0, p.z - box.maxZ))

function distanceToSegment(p: Vec2, a: Vec2, b: Vec2): number {
  const dx = b.x - a.x
  const dz = b.z - a.z
  const lengthSq = dx * dx + dz * dz
  const t = lengthSq === 0 ? 0 : Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.z - a.z) * dz) / lengthSq))
  return Math.hypot(p.x - a.x - dx * t, p.z - a.z - dz * t)
}

/** Metres between a segment and an axis-aligned box; 0 when they meet. */
function segmentToBox(a: Vec2, b: Vec2, box: Box): number {
  if (inside(a, box) || inside(b, box)) return 0
  const corners = [
    { x: box.minX, z: box.minZ },
    { x: box.maxX, z: box.minZ },
    { x: box.maxX, z: box.maxZ },
    { x: box.minX, z: box.maxZ },
  ]
  if (corners.some((corner, i) => segmentsIntersect(a, b, corner, corners[(i + 1) % 4]))) return 0
  return Math.min(distanceToBox(a, box), distanceToBox(b, box), ...corners.map((corner) => distanceToSegment(corner, a, b)))
}

/** Why this stair cannot stand where it is, or null when it can. Only its own level's walls count. */
export function stairProblem(doc: HouseDoc, stair: Stair): string | null {
  const footprint = stairFootprint(stair, stairClimb(doc, stair.levelId))
  if (footprint.some((p) => Math.max(Math.abs(p.x), Math.abs(p.z)) > LOT_HALF + EPSILON)) return 'off the lot'

  // The four directions are axis-aligned, so the footprint is a box.
  const xs = footprint.map((p) => p.x)
  const zs = footprint.map((p) => p.z)
  const box: Box = {
    minX: Math.min(...xs) + TOUCH_SLACK,
    maxX: Math.max(...xs) - TOUCH_SLACK,
    minZ: Math.min(...zs) + TOUCH_SLACK,
    maxZ: Math.max(...zs) - TOUCH_SLACK,
  }
  const crosses = Object.values(doc.walls).some((wall) => {
    if (wall.levelId !== stair.levelId) return false
    const line = wallPolyline(wall)
    return line.slice(1).some((b, i) => segmentToBox(line[i], b, box) < wallReach(wall) - EPSILON)
  })
  return crosses ? 'crosses a wall' : null
}

/**
 * A stair standing at `at`, facing `dir` and `width` wide, fitted to the walls within `radius` (SPEC v11 Q11): the
 * new foot and width, `{ error }` when the gap is too narrow, or null when nothing is caught. Ctrl or the switch
 * off: null, the stair stays as it is.
 */
export function fitAt(
  doc: HouseDoc,
  levelId: Id,
  at: Vec2,
  dir: Stair['dir'],
  width: number,
  radius: number,
  ctrlKey?: boolean,
): Pick<Stair, 'at' | 'width'> | { error: string } | null {
  if (!objectSnapAllowed({ ctrlKey })) return null
  return fitStair(doc, { levelId, at, dir, width }, stairLength(stairClimb(doc, levelId)), radius)
}

/** Where a pointer puts a stair's foot: the points grid, on the lot. */
export const snapStairFoot = (point: Vec2): Vec2 => clampToLot(snapToGrid(point, shapeStep()))

/** The 90 degree direction nearest to foot→point; the x axis wins a tie, and `last` stays while the two coincide. */
export function dirToward(foot: Vec2, point: Vec2, last: Stair['dir']): Stair['dir'] {
  const x = point.x - foot.x
  const z = point.z - foot.z
  if (x === 0 && z === 0) return last
  if (Math.abs(x) >= Math.abs(z)) return x > 0 ? 0 : 2
  return z > 0 ? 1 : 3
}

/** One card step up (+1) or down (-1); a step past a limit stays on the limit. */
export function stepStairWidth(width: number, direction: 1 | -1): number {
  // toFixed drops the float noise stepping leaves behind, so 1 + 0.05 compares equal to 1.05.
  const stepped = Number((Math.round(width / STAIR_WIDTH_STEP + direction) * STAIR_WIDTH_STEP).toFixed(6))
  return Math.min(STAIR_WIDTH_MAX, Math.max(STAIR_WIDTH_MIN, stepped))
}
