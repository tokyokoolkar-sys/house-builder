// v20 track B (SPEC v20 20b): one big house for measuring the app's speed. Dev only: nothing in the app imports it, and
// it is not a reference house (referenceHouses() does not list it). Two storeys, each a 20 x 16 m block of 5 x 4
// rooms of 4 m: 40 rooms in all, with a door in every inner wall, a window in every outer wall, three pieces of
// furniture in each room, a spiral stair up in a ground room, a flat roof over the upper block, a picket fence round
// a 60 x 60 lot and 20 plants on a ring. It is built with the same calls the tools make (insertWalls, newFurniture,
// newRoof, stairProblem), so it is the house the app would make by hand, only bigger.
import { DEFAULT_FINISH } from '../core/finishes'
import { emptyDoc } from '../core/doc'
import { OPENING_PRESETS, ROOF_SLAB_DEFAULT, WALL_HEIGHT } from '../core/constants'
import type { FurnitureKind, HouseDoc, Id, OpeningPreset, RoofStyle, Stair, Vec2, Wall } from '../core/types'
import { arcLength } from '../features/walls/arc'
import { insertWalls, type Segment } from '../features/walls/graph'
import { newFurniture } from '../features/furniture/furnitureKinds'
import { railingOf } from '../features/railings/railingPlace'
import { newRoof } from '../features/roofs/room'
import { stairProblem } from '../features/stairs/stairRules'

/** The block: 20 m across x, 16 m across z, centred on the origin. */
const BLOCK_HALF_X = 10
const BLOCK_HALF_Z = 8
/** The inner walls: four lines across the block (each runs the full length in z), three in x. */
const INNER_X = [-6, -2, 2, 6]
const INNER_Z = [-4, 0, 4]
/** The lot: 60 m square, its edge fenced at 30 m from the centre. */
const LOT = 60
const FENCE = 30
/** The plants stand on a ring this far from the centre, inside the fence. */
const PLANT_RING = 25
/** Each room's pieces stand at its centre and at two points this far off it, diagonally. */
const OFFSET = 1
/** Kinds no more than 1.6 m across in either direction, so a piece 1 m off the room's centre stands clear of its walls. */
const ROOM_KINDS: FurnitureKind[] = [
  'desk', 'wardrobe', 'sofa-2', 'coffee-table', 'dining-table-4', 'dining-chair', 'bookshelf', 'armchair', 'wc', 'basin',
  'fridge', 'bedside-table', 'tall-unit', 'washing-machine', 'dining-table-round', 'desk-chair', 'shower',
]
const PLANT_KINDS: FurnitureKind[] = ['shrub', 'small-tree', 'tree', 'planter']

let counter = 0
let kindCount = 0
/** Stable ids, as referenceHouses makes them, so a rebuilt house diffs cleanly. */
const nextId = (prefix: string): Id => `big-${prefix}-${++counter}`

const rect = (x0: number, z0: number, x1: number, z1: number): Vec2[] => [
  { x: x0, z: z0 },
  { x: x1, z: z0 },
  { x: x1, z: z1 },
  { x: x0, z: z1 },
]

/** A closed loop of straight walls through the points. */
const loop = (points: Vec2[]): Segment[] => points.map((p, i) => [p, points[(i + 1) % points.length]])

function walls(doc: HouseDoc, segments: Segment[], levelId: Id): HouseDoc {
  const result = insertWalls(doc, segments, levelId)
  if ('error' in result) throw new Error(result.error)
  return 'doc' in result ? result.doc : doc
}

/** An opening at `along` (0..1 of the wall's length, measured from its a end), with the preset's size. */
function opening(doc: HouseDoc, wallId: Id, preset: OpeningPreset, along: number): void {
  const spec = structuredClone(OPENING_PRESETS[preset])
  const id = nextId('opening')
  doc.openings[id] = {
    ...spec,
    id,
    wallId,
    offset: arcLength(doc.walls[wallId]) * along,
    flip: false,
    frame: DEFAULT_FINISH.frame(spec.style),
    leaf: DEFAULT_FINISH.leaf(),
  }
}

function roof(doc: HouseDoc, levelId: Id, nodes: Vec2[], style: RoofStyle, overhang: number, pitchDeg = 35): Id {
  const id = nextId('roof')
  doc.roofs[id] = newRoof(id, { nodes, bulges: nodes.map(() => 0) }, {
    levelId,
    style,
    pitchDeg,
    pitchDegB: pitchDeg,
    ridgeAlongFirstEdge: true,
    overhang,
    baseOffset: 0,
    slabThickness: ROOF_SLAB_DEFAULT,
  })
  return id
}

/** A piece of furniture at a catalogue size, its body centred on `at`. */
function furniture(doc: HouseDoc, levelId: Id, kind: FurnitureKind, at: Vec2, rotationDeg: number): void {
  const piece = { ...newFurniture(kind, at, levelId, rotationDeg), id: nextId('furniture') }
  doc.furniture[piece.id] = piece
}

/** The 5 x 4 rooms of the block on one level, their walls, doors and windows, and their furniture. */
function block(doc: HouseDoc, levelId: Id): HouseDoc {
  const outline = rect(-BLOCK_HALF_X, -BLOCK_HALF_Z, BLOCK_HALF_X, BLOCK_HALF_Z)
  let next = walls(doc, loop(outline), levelId)
  next = walls(next, [
    ...INNER_X.map((x): Segment => [{ x, z: -BLOCK_HALF_Z }, { x, z: BLOCK_HALF_Z }]),
    ...INNER_Z.map((z): Segment => [{ x: -BLOCK_HALF_X, z }, { x: BLOCK_HALF_X, z }]),
  ], levelId)

  // Every wall piece of the level: an outer piece lies on the block's edge, an inner one does not.
  const pieces = Object.values(next.walls).filter((wall) => wall.levelId === levelId)
  for (const wall of pieces) {
    if (isOuter(wall)) opening(next, wall.id, 'windowSmall', 0.5)
    else opening(next, wall.id, 'door', 0.5)
  }

  // Three pieces in each room, the kinds in turn round the whole block.
  for (const centre of roomCentres()) {
    for (const offset of [{ x: 0, z: 0 }, { x: OFFSET, z: OFFSET }, { x: -OFFSET, z: -OFFSET }]) {
      furniture(next, levelId, ROOM_KINDS[kindCount++ % ROOM_KINDS.length], { x: centre.x + offset.x, z: centre.z + offset.z }, 0)
    }
  }
  return next
}

/** Whether a wall piece lies along the block's edge (its outside) rather than between two rooms. */
function isOuter(wall: Wall): boolean {
  if (wall.a.x === wall.b.x) return Math.abs(wall.a.x) === BLOCK_HALF_X
  if (wall.a.z === wall.b.z) return Math.abs(wall.a.z) === BLOCK_HALF_Z
  return false
}

/** The middle of each of the 20 rooms: columns between the inner lines in x, rows between them in z. */
function roomCentres(): Vec2[] {
  const xs = [-8, -4, 0, 4, 8]
  const zs = [-6, -2, 2, 6]
  return zs.flatMap((z) => xs.map((x) => ({ x, z })))
}

/**
 * The big house: 60 x 60 lot, two levels of the block (ground and one above, added as addLevel adds one: an id and
 * the default wall height), a spiral stair up in the ground room at the south west corner, a flat roof over the upper
 * block, a picket fence round the lot's edge and 20 plants on a ring.
 */
export function bigHouse(): HouseDoc {
  counter = 0
  kindCount = 0
  let doc = emptyDoc()
  doc.lot = { w: LOT, d: LOT }
  const g = doc.levels[0].id
  const up = nextId('level')
  doc.levels.push({ id: up, height: WALL_HEIGHT })

  doc = block(doc, g)
  doc = block(doc, up)

  // The stair: a spiral (its post at `at`, radius 1.1 m, so it stands clear of the room's walls) climbing to the upper level.
  const stair: Stair = { id: nextId('stair'), levelId: g, at: { x: -8, z: -6 }, dir: 0, width: 1, kind: 'spiral', finish: DEFAULT_FINISH.stair() }
  const problem = stairProblem(doc, stair)
  if (problem) throw new Error(`big house stair: ${problem}`)
  doc.stairs[stair.id] = stair

  roof(doc, up, rect(-BLOCK_HALF_X, -BLOCK_HALF_Z, BLOCK_HALF_X, BLOCK_HALF_Z), 'flat', 0)

  // The fence: four picket runs round the lot's edge, 240 m in all.
  const edge: Vec2[][] = [
    [{ x: -FENCE, z: -FENCE }, { x: FENCE, z: -FENCE }],
    [{ x: FENCE, z: -FENCE }, { x: FENCE, z: FENCE }],
    [{ x: FENCE, z: FENCE }, { x: -FENCE, z: FENCE }],
    [{ x: -FENCE, z: FENCE }, { x: -FENCE, z: -FENCE }],
  ]
  for (const nodes of edge) {
    const id = nextId('railing')
    doc.railings[id] = railingOf(id, g, nodes, 'picket', 0, 1.2)
  }

  // The plants: 20 on the ring, the four kinds in turn.
  for (let k = 0; k < 20; k++) {
    const angle = (2 * Math.PI * k) / 20
    furniture(doc, g, PLANT_KINDS[k % PLANT_KINDS.length], { x: PLANT_RING * Math.cos(angle), z: PLANT_RING * Math.sin(angle) }, 0)
  }
  return doc
}
