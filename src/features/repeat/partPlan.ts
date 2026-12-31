// v57 (SPEC v57 rule 8): a saved part as it is seen from above, out of its own data: outlines in their own colours, the lower storey first and in
// each what stands higher over what it stands on. Pure.
import type { LoneOpening } from '../../core/clipboard'
import { resolveColor } from '../../core/finishes'
import { clipShapes, type Clip } from '../../core/group'
import { leavesOf, swings } from '../../core/openingShape'
import { stairFootprint } from '../../core/stairs'
import type { ColorRef, Opening, Vec2, Wall } from '../../core/types'
import { floorOutline } from '../floors/floorOutline'
import { defaultFurnitureFinish } from '../furniture/furnitureKinds'
import { furnitureCorners } from '../furniture/furniturePose'
import { isPlant } from '../furniture/plants'
import { shapePlanCorners } from '../shapes/geometry'
import { arcLength, arcOf, pointAt } from '../walls/arc'
import { footprintRing } from '../walls/footprintRing'

export interface Outline {
  points: readonly Vec2[]
  fill: string
  /** seen through: a roof, or nothing of the part itself would show */
  through?: boolean
  /** a line and no surface: a railing, and the swing of a door */
  open?: boolean
}

const GLASS = '#cfe3ea'
const LEAVES = '#7f9a63'
const NOTHING = '#f3e9d8'
const ROUND = 16
const RAILING = 0.06

const around = ({ x, z }: Vec2, radius: number, from = 0, to = 2 * Math.PI, steps = ROUND): Vec2[] =>
  Array.from({ length: steps + 1 }, (_, i) => {
    const angle = from + ((to - from) * i) / steps
    return { x: x + radius * Math.cos(angle), z: z + radius * Math.sin(angle) }
  })

const square = ({ x, z }: Vec2, half: number): Vec2[] => [
  { x: x - half, z: z - half },
  { x: x + half, z: z - half },
  { x: x + half, z: z + half },
  { x: x - half, z: z + half },
]

/** The outer line round some points: a shape is known here by the corners of its box, which may be tilted. */
export function hull(points: readonly Vec2[]): Vec2[] {
  const sorted = [...points].sort((a, b) => a.x - b.x || a.z - b.z)
  const half = (from: readonly Vec2[]) => {
    const out: Vec2[] = []
    for (const p of from) {
      while (out.length > 1 && (out[out.length - 1].x - out[out.length - 2].x) * (p.z - out[out.length - 2].z) - (out[out.length - 1].z - out[out.length - 2].z) * (p.x - out[out.length - 2].x) <= 1e-9) out.pop()
      out.push(p)
    }
    return out.slice(0, -1)
  }
  return [...half(sorted), ...half(sorted.reverse())]
}

/** The stretch of a wall from one length along it to another: it bows out by less than the whole of it does. */
function stretch(wall: Wall, from: number, to: number): Wall {
  const arc = arcOf(wall)
  const bulge = arc ? Math.sign(wall.bulge) * arc.radius * (1 - Math.cos((to - from) / arc.radius / 2)) : 0
  return { ...wall, a: pointAt(wall, from), b: pointAt(wall, to), bulge }
}

const colour = (finish: { color: ColorRef }) => resolveColor(finish.color)

const openingFill = ({ fill, leaf }: Pick<Opening, 'fill' | 'leaf'>) => (fill === 'none' ? NOTHING : fill === 'glass' ? GLASS : colour(leaf))

function openingOutline(wall: Wall, opening: Pick<Opening, 'offset' | 'width' | 'fill' | 'leaf'>): Outline {
  const [from, to] = [Math.max(0, opening.offset - opening.width / 2), Math.min(arcLength(wall), opening.offset + opening.width / 2)]
  return { points: footprintRing(stretch(wall, from, to)), fill: openingFill(opening) }
}

export function clipOutlines(clip: Clip): Outline[] {
  const heightOf = new Map(clip.levels.map(({ id, height }) => [id, height]))
  const walls = new Map(clip.walls.map((wall) => [wall.id, wall]))
  return clip.levels.flatMap(({ id }): Outline[] => {
    const on = <T extends { levelId: string }>(list: readonly T[] | undefined) => (list ?? []).filter(({ levelId }) => levelId === id)
    return [
      ...on(clip.floors).map((floor) => ({ points: floorOutline(floor), fill: colour(floor.finish) })),
      ...on(clip.voids).map((hole) => ({ points: floorOutline(hole), fill: NOTHING })),
      ...on(clip.stairs).map((stair) => ({ points: stairFootprint(stair, stair.climb ?? heightOf.get(id)!), fill: colour(stair.finish) })),
      ...on(clip.furniture).map((piece) => ({
        points: isPlant(piece.kind) ? around(piece.at, Math.min(piece.width, piece.depth) / 2) : furnitureCorners(piece),
        fill: isPlant(piece.kind) ? LEAVES : colour(piece.finish ?? defaultFurnitureFinish(piece.kind)),
      })),
      ...on([...clipShapes(clip), ...(clip.attached ?? [])]).map((shape) => ({ points: hull(shapePlanCorners(shape)), fill: colour(shape.finish) })),
      ...on(clip.railings).map((railing) => ({ points: railing.nodes, fill: colour(railing.finish), open: true })),
      ...on(clip.columns).map(({ at, section, width, finish }) => ({ points: section === 'round' ? around(at, width / 2) : square(at, width / 2), fill: colour(finish) })),
      ...on(clip.walls).map((wall) => ({ points: footprintRing(wall), fill: colour(wall.finish.left) })),
      ...clip.openings.flatMap((opening) => {
        const wall = walls.get(opening.wallId)
        return wall?.levelId === id ? [openingOutline(wall, opening)] : []
      }),
      ...on(clip.roofs).map((roof) => ({ points: floorOutline(roof), fill: colour(roof.slopes), through: true })),
    ]
  })
}

/** A door or window alone, in a piece of wall: how far a door swings tells it from a window; one of glass has its frame's colour (SPEC v57 rule 55). */
export function openingOutlines(lone: Pick<LoneOpening, 'width' | 'fill' | 'leaf'> & Partial<LoneOpening>): Outline[] {
  const { width, fill, leaf, frame } = lone
  const glassDoor = swings({ sill: 0, height: 0, ...lone })
  const [half, deep, beside] = [width / 2, 0.1, 0.5]
  const box = (from: number, to: number): Vec2[] => [{ x: from, z: -deep }, { x: to, z: -deep }, { x: to, z: deep }, { x: from, z: deep }]
  const wall = resolveColor('chalk')
  const leaves = fill === 'door' ? 1 : fill === 'doubleDoor' ? 2 : glassDoor ? leavesOf(width) : 0
  const swinging = leaves === 1 ? [{ hinge: -half, reach: width }] : leaves === 2 ? [{ hinge: -half, reach: half }, { hinge: half, reach: -half }] : []
  return [
    { points: box(-half - beside, -half), fill: wall },
    { points: box(half, half + beside), fill: wall },
    { points: box(-half, half), fill: openingFill({ fill, leaf }) },
    ...swinging.map(({ hinge, reach }) => ({
      points: [{ x: hinge, z: 0 }, ...around({ x: hinge, z: deep }, Math.abs(reach), Math.PI / 2, reach > 0 ? 0 : Math.PI, 8)],
      fill: colour(glassDoor && frame ? frame : leaf),
      open: true,
    })),
  ]
}

/** The box round them all, with room for their lines: x, z, width, depth; null for nothing to see. */
export function boxOf(outlines: readonly Outline[]): [number, number, number, number] | null {
  const points = outlines.flatMap((one) => one.points)
  if (points.length === 0) return null
  const [xs, zs] = [points.map((p) => p.x), points.map((p) => p.z)]
  const least = (values: readonly number[]) => values.reduce((a, b) => Math.min(a, b))
  const most = (values: readonly number[]) => values.reduce((a, b) => Math.max(a, b))
  const [x, z] = [least(xs), least(zs)]
  const [width, depth] = [most(xs) - x, most(zs) - z]
  const room = Math.max(width, depth, 0.5) * 0.06 + RAILING
  return [x - room, z - room, width + 2 * room, depth + 2 * room]
}
