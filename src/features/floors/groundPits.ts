// v13 (SPEC rule 16): the holes a sunken floor cuts in the ground, as plain numbers. The lot's bands are split at the
// depths the pits reach, and each piece that a pit passes through gets the pit's outline as a hole. Pure, tested.
import { BufferAttribute, BufferGeometry } from 'three'
import { GROUND_LEVEL_ID, LOT_HALF, LOT_SIZE } from '../../core/constants'
import type { HouseDoc, Vec2 } from '../../core/types'
import { pointInPolygon } from '../../core/geometry'
import { flushOutline } from './flush'
import { grow, slabTriangles } from './slab'

/** A sunken floor: its outline as the floor is drawn (flushed to the walls), and its depth (the floor's height, below 0). */
export interface Pit {
  outline: Vec2[]
  depth: number
}

/** The hole is cut this much deeper than the floor, so the ground under the floor never shares its top. */
export const PIT_FLOOR_GAP = 0.002
/** The hole is this much wider than the pit's walls, so the ground's cut walls never share their plane. */
export const PIT_WALL_GAP = 0.002

/** The sunken floors on the ground, as the house shows them. */
export function pitsOf(doc: HouseDoc): Pit[] {
  return Object.values(doc.floors)
    .filter((floor) => floor.levelId === GROUND_LEVEL_ID && floor.height < 0)
    .map((floor) => ({ outline: flushOutline(doc, floor.levelId, floor.nodes), depth: floor.height }))
}

/** A piece of one of the lot's bands, between two heights, with the holes that go through it. */
export interface GroundPiece {
  top: number
  bottom: number
  holes: Vec2[][]
}

/** The lot's outline, as the bands are drawn: a square of LOT_SIZE. */
export const LOT_SQUARE: Vec2[] = [
  { x: -LOT_HALF, z: -LOT_HALF },
  { x: LOT_HALF, z: -LOT_HALF },
  { x: LOT_HALF, z: LOT_HALF },
  { x: -LOT_HALF, z: LOT_HALF },
]

/** Each pit's hole in the ground: its outline, a little wider than the pit's walls. */
const holeOf = (pit: Pit): Vec2[] => grow(pit.outline, () => PIT_WALL_GAP)

/**
 * One band of the ground (from `top` down to `bottom`, both at or below 0), split where the pits reach down, each
 * piece with the holes that pass through it. A pit passes through a piece when the piece lies below its hole's
 * depth, so the hole's bottom is the piece's bottom.
 */
export function groundPieces(top: number, bottom: number, pits: readonly Pit[]): GroundPiece[] {
  const cuts = [top, bottom, ...pits.map((pit) => pit.depth - PIT_FLOOR_GAP)].filter((y) => y <= top + 1e-9 && y >= bottom - 1e-9)
  const levels = [...new Set(cuts.map((y) => Math.round(y * 1e6) / 1e6))].sort((a, b) => b - a)
  const pieces: GroundPiece[] = []
  for (let i = 0; i + 1 < levels.length; i++) {
    const [hi, lo] = [levels[i], levels[i + 1]]
    // The pit spans [depth - gap, 0]; a piece lies in it when its bottom is at or above the hole's bottom.
    const holes = pits.filter((pit) => pit.depth - PIT_FLOOR_GAP <= lo + 1e-9).map(holeOf)
    pieces.push({ top: hi, bottom: lo, holes })
  }
  return pieces
}

/**
 * A piece of the ground with holes in it, as a geometry the band's material can take: its UVs run across the lot,
 * as the box of a band does.
 */
export function holedGeometry(piece: GroundPiece): BufferGeometry {
  const { positions } = slabTriangles(LOT_SQUARE, piece.holes, piece.bottom, piece.top)
  const count = positions.length / 3
  const uvs = new Float32Array(count * 2)
  for (let i = 0; i < count; i++) {
    uvs[i * 2] = (positions[i * 3] + LOT_HALF) / LOT_SIZE
    uvs[i * 2 + 1] = (positions[i * 3 + 2] + LOT_HALF) / LOT_SIZE
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new BufferAttribute(uvs, 2))
  geometry.computeVertexNormals()
  return geometry
}

/** Inside the polygon or on its edge: the ray test alone counts a point on a +x or +z edge as outside. */
function onOrInside(p: Vec2, polygon: readonly Vec2[]): boolean {
  if (pointInPolygon(p, polygon)) return true
  return polygon.some((a, i) => {
    const b = polygon[(i + 1) % polygon.length]
    const dx = b.x - a.x
    const dz = b.z - a.z
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz || 1)))
    return Math.hypot(a.x + t * dx - p.x, a.z + t * dz - p.z) < 1e-6
  })
}

/**
 * The outlines of the sunken floors lying in a room (edges on its walls' line included), which open holes in its
 * floor (v14 review of v13). A pit that crosses the room's edge is left out: its part in the room stays covered.
 */
export function pitsInRoom(doc: HouseDoc, polygon: readonly Vec2[]): Vec2[][] {
  return pitsOf(doc)
    .map((pit) => pit.outline)
    .filter((outline) => outline.every((p) => onOrInside(p, polygon)))
}
