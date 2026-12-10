// The generic reference houses (SPEC v8 Q2), built with the app's own rules so they can be rebuilt
// at any time. Dev only: nothing in the app imports this. Run it in a page of the dev server:
//   const { referenceHouses } = await import('/src/dev/referenceHouses.ts')
// and write each doc to reference/<name>.json.
import { DEFAULT_FINISH } from '../core/finishes'
import { emptyDoc } from '../core/doc'
import { OPENING_PRESETS, ROOF_SLAB_DEFAULT, WALL_HEIGHT } from '../core/constants'
import type { HouseDoc, Id, OpeningPreset, Vec2 } from '../core/types'
import { newRoof } from '../features/roofs/room'
import { stairProblem } from '../features/stairs/stairRules'
import { arcLength } from '../features/walls/arc'
import { insertWalls, type Segment } from '../features/walls/graph'
import { samePoint } from '../features/walls/planar'

let counter = 0
/** Stable ids, so a rebuilt house diffs cleanly against the committed one. */
const nextId = (prefix: string): Id => `${prefix}-${++counter}`

function walls(doc: HouseDoc, segments: Segment[], levelId: Id): HouseDoc {
  const result = insertWalls(doc, segments, levelId)
  if ('error' in result) throw new Error(result.error)
  return 'doc' in result ? result.doc : doc
}

/** A closed loop of straight walls through the points. */
const loop = (points: Vec2[]): Segment[] => points.map((p, i) => [p, points[(i + 1) % points.length]])

/** The wall of that level running from a to b (either way round). */
function wallBetween(doc: HouseDoc, levelId: Id, a: Vec2, b: Vec2): Id {
  const wall = Object.values(doc.walls).find(
    (w) => w.levelId === levelId && ((samePoint(w.a, a) && samePoint(w.b, b)) || (samePoint(w.a, b) && samePoint(w.b, a))),
  )
  if (!wall) throw new Error(`no wall from ${a.x},${a.z} to ${b.x},${b.z}`)
  return wall.id
}

/** An opening at `along` (0..1 of the wall's length, measured from its a end). */
function opening(doc: HouseDoc, wallId: Id, preset: OpeningPreset, along: number, patch: Partial<HouseDoc['openings'][Id]> = {}): void {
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
    ...patch,
  }
}

function roof(doc: HouseDoc, levelId: Id, nodes: Vec2[], style: 'flat' | 'gable', overhang: number): void {
  const id = nextId('roof')
  doc.roofs[id] = newRoof(id, { nodes, bulges: nodes.map(() => 0) }, {
    levelId,
    style,
    pitchDeg: 35,
    pitchDegB: 35,
    ridgeAlongFirstEdge: true,
    overhang,
    baseOffset: 0,
    slabThickness: ROOF_SLAB_DEFAULT,
  })
}

const rect = (x0: number, z0: number, x1: number, z1: number): Vec2[] => [
  { x: x0, z: z0 },
  { x: x1, z: z0 },
  { x: x1, z: z1 },
  { x: x0, z: z1 },
]

/** One storey, glass on both long sides, a flat roof. */
function glassBox(): HouseDoc {
  let doc = emptyDoc()
  const g = doc.levels[0].id
  const box = rect(-4, -3, 4, 3)
  doc = walls(doc, loop(box), g)
  opening(doc, wallBetween(doc, g, box[0], box[1]), 'glassWall', 0.5, { height: WALL_HEIGHT, width: 6, panes: { across: 4, down: 1 } })
  opening(doc, wallBetween(doc, g, box[2], box[3]), 'glassWall', 0.5, { height: WALL_HEIGHT, width: 6, panes: { across: 4, down: 1 } })
  opening(doc, wallBetween(doc, g, box[1], box[2]), 'door', 0.5)
  roof(doc, g, box, 'flat', 0.6)
  return doc
}

/** Two storeys, an inner wall, a stair, a gable roof and a porch roof on two columns. */
function cottage(): HouseDoc {
  let doc = emptyDoc()
  const g = doc.levels[0].id
  const up = nextId('level')
  doc.levels.push({ id: up, height: 2.6 })
  const box = rect(-4, -3, 4, 3)
  doc = walls(doc, loop(box), g)
  doc = walls(doc, [[{ x: 1, z: -3 }, { x: 1, z: 3 }]], g)
  doc = walls(doc, loop(box), up)
  // Front (z = 3): a door into the big room, windows either side; upstairs windows.
  const front = wallBetween(doc, g, { x: -4, z: 3 }, { x: 1, z: 3 })
  opening(doc, front, 'door', 0.5)
  opening(doc, front, 'windowTall', 0.15)
  opening(doc, wallBetween(doc, g, { x: 1, z: 3 }, { x: 4, z: 3 }), 'windowSmall', 0.5)
  opening(doc, wallBetween(doc, g, { x: -4, z: -3 }, { x: -4, z: 3 }), 'windowTall', 0.5)
  opening(doc, wallBetween(doc, up, box[2], box[3]), 'windowSmall', 0.3)
  opening(doc, wallBetween(doc, up, box[2], box[3]), 'windowSmall', 0.7)
  // The stair climbs along the side wall of the big room, front to back.
  const stair = { id: nextId('stair'), levelId: g, at: { x: -3.3, z: 2.5 }, dir: 3 as const, width: 1, finish: DEFAULT_FINISH.stair() }
  const problem = stairProblem(doc, stair)
  if (problem) throw new Error(problem)
  doc.stairs[stair.id] = stair
  roof(doc, up, box, 'gable', 0.4)
  // Porch: a flat roof in front of the door, its outer corners on columns.
  for (const x of [-3, 0]) {
    const id = nextId('column')
    doc.columns[id] = { id, levelId: g, at: { x, z: 5 }, section: 'square', width: 0.2, height: WALL_HEIGHT, finish: DEFAULT_FINISH.steel() }
  }
  roof(doc, g, rect(-3.1, 3.075, 0.1, 5.1), 'flat', 0)
  return doc
}

/** A double-height half behind a void with a railing, and a raised platform in the other half. */
function splitLevel(): HouseDoc {
  let doc = emptyDoc()
  const g = doc.levels[0].id
  const up = nextId('level')
  doc.levels.push({ id: up, height: 3 })
  const box = rect(-4, -4, 4, 4)
  doc = walls(doc, loop(box), g)
  doc = walls(doc, loop(box), up)
  opening(doc, wallBetween(doc, g, box[2], box[3]), 'doubleDoor', 0.5)
  opening(doc, wallBetween(doc, g, box[0], box[1]), 'glassWall', 0.5, { height: WALL_HEIGHT, width: 5 })
  opening(doc, wallBetween(doc, up, box[0], box[1]), 'glassWall', 0.5, { height: 3, width: 5 })
  const voidId = nextId('void')
  doc.voids[voidId] = { id: voidId, levelId: up, nodes: rect(-3.925, -3.925, 3.925, -0.5), railing: true, railingFinish: DEFAULT_FINISH.steel() }
  const platform = nextId('floor')
  doc.floors[platform] = {
    id: platform,
    levelId: g,
    nodes: rect(-3.925, 1, 3.925, 3.925),
    finish: DEFAULT_FINISH.floor('stone'),
    height: 0.6,
    sideFinish: DEFAULT_FINISH.wall('sand'),
  }
  roof(doc, up, box, 'flat', 0.3)
  return doc
}

/** A small gabled room turned 15°: no wall is square to the grid (corners, mitres, the gable frame). */
function turned(): HouseDoc {
  let doc = emptyDoc()
  const g = doc.levels[0].id
  const turn = (15 * Math.PI) / 180
  const box = rect(-3, -2, 3, 2).map(({ x, z }) => ({ x: x * Math.cos(turn) - z * Math.sin(turn), z: x * Math.sin(turn) + z * Math.cos(turn) }))
  doc = walls(doc, loop(box), g)
  opening(doc, wallBetween(doc, g, box[2], box[3]), 'door', 0.4)
  opening(doc, wallBetween(doc, g, box[0], box[1]), 'windowTall', 0.5)
  roof(doc, g, box, 'gable', 0.3)
  return doc
}

/**
 * v13 (SPEC rules 1-18): a 3 m ground block with a lounge sunk 0.4 m and a 0.45 m platform carrying a wall, and a wing
 * whose level starts at +1.5 m over a carport on posts, reached by a straight stair of 9 risers from the ground.
 */
function splitHouse(): HouseDoc {
  let doc = emptyDoc()
  const g = doc.levels[0].id
  const half = nextId('level')
  doc.levels.push({ id: half, height: 2.6, base: 1.5 })
  const block = rect(-6, -4, 0, 4)
  const wing = rect(0, -4, 6, 4)
  doc = walls(doc, loop(block), g)
  // The wall the block and the wing share is one tall wall up to the wing's top; the wing draws the other three.
  const shared = wallBetween(doc, g, block[1], block[2])
  doc.walls[shared].heightTo = half
  doc = walls(doc, [[wing[0], wing[1]], [wing[1], wing[2]], [wing[2], wing[3]]], half)
  opening(doc, wallBetween(doc, g, block[2], block[3]), 'door', 0.3)
  opening(doc, wallBetween(doc, g, block[0], block[1]), 'windowTall', 0.4)
  opening(doc, wallBetween(doc, half, wing[0], wing[1]), 'windowSmall', 0.5)
  // The stair arrives through an opening at the wing's floor in the shared wall.
  const across = doc.walls[shared].a.z < 0 ? (-1.2 + 4) / 8 : (4 + 1.2) / 8
  opening(doc, shared, 'windowTall', across, { sill: 1.5, height: 2.1, width: 0.9 })
  const lounge = nextId('floor')
  doc.floors[lounge] = { id: lounge, levelId: g, nodes: rect(-5.5, -3.5, -2.5, 0), finish: DEFAULT_FINISH.floor('oak'), height: -0.4, sideFinish: DEFAULT_FINISH.wall('sand') }
  const platform = nextId('floor')
  doc.floors[platform] = { id: platform, levelId: g, nodes: rect(-5.5, 1.5, -2.5, 3.5), finish: DEFAULT_FINISH.floor('stone'), height: 0.45, sideFinish: DEFAULT_FINISH.wall('sand') }
  // A low wall standing on the platform (v13 rule 10).
  const ends: Segment = [{ x: -5, z: 2.5 }, { x: -3, z: 2.5 }]
  doc = walls(doc, [ends], g)
  doc.walls[wallBetween(doc, g, ends[0], ends[1])].base = 0.45
  // Posts under the wing's slab (1.5 - 0.2 = 1.3 m).
  for (const [x, z] of [[3, -3.9], [3, 3.9], [5.9, -3.9], [5.9, 3.9]]) {
    const id = nextId('column')
    doc.columns[id] = { id, levelId: g, at: { x, z }, section: 'square', width: 0.2, height: 1.3, finish: DEFAULT_FINISH.steel() }
  }
  const stair = nextId('stair')
  doc.stairs[stair] = { id: stair, levelId: g, at: { x: -2.6, z: -1.2 }, dir: 0, width: 0.9, finish: DEFAULT_FINISH.stair(), railing: true }
  const problem = stairProblem(doc, doc.stairs[stair])
  if (problem) throw new Error(`split-house stair: ${problem}`)
  roof(doc, g, block, 'flat', 0.3)
  roof(doc, half, wing, 'flat', 0.3)
  return doc
}

export function referenceHouses(): Record<string, HouseDoc> {
  counter = 0
  // New houses go last, so the ids of the older ones stay as they were.
  return { 'glass-box': glassBox(), cottage: cottage(), 'split-level': splitLevel(), turned: turned(), 'split-house': splitHouse() }
}
