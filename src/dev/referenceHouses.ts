// The generic reference houses (SPEC v8 Q2), built with the app's own rules so they can be rebuilt
// at any time. Dev only: nothing in the app imports this. Run it in a page of the dev server:
//   const { referenceHouses } = await import('/src/dev/referenceHouses.ts')
// and write each doc to reference/<name>.json.
import { DEFAULT_FINISH } from '../core/finishes'
import { emptyDoc } from '../core/doc'
import { OPENING_PRESETS, ROOF_SLAB_DEFAULT, ROOF_SLAB_MIN, SHAPE_SIZE_MIN, WALL_HEIGHT } from '../core/constants'
import type { Facade, Furniture, FurnitureKind, FloorShape, FreeShape, HouseDoc, Id, OpeningPreset, Railing, RoofStyle, Side, Stair, Vec2 } from '../core/types'
import { levelBase } from '../core/levels'
import { freeEdgeRailings, railingOf } from '../features/railings/railingPlace'
import { newRoof } from '../features/roofs/room'
import { roofSurfaceAt } from '../features/roofs/surface'
import { stairProblem } from '../features/stairs/stairRules'
import { arcLength, leftNormalAt, pointAt } from '../features/walls/arc'
import { insertWalls, type Segment } from '../features/walls/graph'
import { fitDormer, newDormer } from '../features/roofs/dormerEdit'
import { wallPresetShape } from '../features/shapes/wallSnap'
import { samePoint } from '../features/walls/planar'
import { newFurniture } from '../features/furniture/furnitureKinds'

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

/**
 * v15 (SPEC v15): a two-room house on an L plan under a hip roof, two storeys, with a straight stair carrying handrails
 * on both sides; a shed-roofed annexe whose high outer wall rises "up to roof" with a window in the raised part; a
 * terrace on posts in the L's inner corner whose flat roof is a deck off the upper floor, a solid parapet on its free
 * edges; and a 1.2 m platform in the big room with a glass railing round it.
 */
function v15House(): HouseDoc {
  let doc = emptyDoc()
  const g = doc.levels[0].id
  const up = nextId('level')
  doc.levels.push({ id: up, height: 2.6 })
  const ell = [{ x: 0, z: 0 }, { x: 8, z: 0 }, { x: 8, z: 4 }, { x: 4, z: 4 }, { x: 4, z: 8 }, { x: 0, z: 8 }]
  doc = walls(doc, loop(ell), g)
  // The two rooms: the long one along z 0..4, and the one in the L's leg.
  doc = walls(doc, [[{ x: 0, z: 4 }, { x: 4, z: 4 }]], g)
  doc = walls(doc, loop(ell), up)
  opening(doc, wallBetween(doc, g, ell[0], ell[1]), 'door', 0.85)
  opening(doc, wallBetween(doc, g, { x: 0, z: 0 }, { x: 0, z: 4 }), 'windowTall', 0.5)
  opening(doc, wallBetween(doc, g, ell[4], ell[5]), 'windowSmall', 0.5)
  opening(doc, wallBetween(doc, g, { x: 0, z: 4 }, { x: 4, z: 4 }), 'door', 0.5)
  opening(doc, wallBetween(doc, up, ell[0], ell[1]), 'windowSmall', 0.5)
  // Upstairs, a door out onto the deck.
  opening(doc, wallBetween(doc, up, ell[2], ell[3]), 'door', 0.5)

  // The stair climbs along the long room's front wall towards +x, with handrails both sides.
  const stair: Stair = { id: nextId('stair'), levelId: g, at: { x: 0.4, z: 0.65 }, dir: 0, width: 1, finish: DEFAULT_FINISH.stair(), railing: true, handrail: 'both' }
  const problem = stairProblem(doc, stair)
  if (problem) throw new Error(`v15 stair: ${problem}`)
  doc.stairs[stair.id] = stair

  roof(doc, up, ell, 'hip', 0.4, 30)

  // The annexe east of the long room, under a shed roof rising to its outer wall (edge 1, x = 11).
  const annexe = rect(8, 0, 11, 4)
  doc = walls(doc, [[annexe[0], annexe[1]], [annexe[1], annexe[2]], [annexe[2], annexe[3]]], g)
  opening(doc, wallBetween(doc, g, { x: 8, z: 0 }, { x: 8, z: 4 }), 'door', 0.5)
  const shed = roof(doc, g, annexe, 'shed', 0.3, 25)
  doc.roofs[shed].highEdge = 1
  const high = wallBetween(doc, g, annexe[1], annexe[2])
  doc.walls[high].toRoof = true
  // A window in the raised part, over the wall's own height and under the roof there.
  const sill = doc.levels[0].height + 0.15
  const window = { sill, height: 0.6, width: 1.2 }
  const under = roofSurfaceAt(doc, doc.roofs[shed], { x: 11, z: 2 })!.under - levelBase(doc, g)
  if (sill + window.height >= under) throw new Error(`v15 annexe window: its top ${sill + window.height} is over the roof's ${under}`)
  opening(doc, high, 'windowSmall', 0.5, window)

  // The terrace in the L's inner corner: a flat roof on a post, its top the upper floor, a parapet on its free edges.
  const terrace = rect(4, 4, 8, 8)
  const post = nextId('column')
  doc.columns[post] = { id: post, levelId: g, at: { x: 7.9, z: 7.9 }, section: 'square', width: 0.2, height: WALL_HEIGHT, finish: DEFAULT_FINISH.steel() }
  const deck = roof(doc, g, terrace, 'flat', 0)
  // A new doc before each placement, as a commit makes: what the walker meets is kept per doc.
  doc = { ...doc, railings: { ...doc.railings } }
  for (const railing of freeEdgeRailings(doc, { kind: 'roof', id: deck }, () => nextId('railing'))) doc.railings[railing.id] = railing

  // A 1.2 m platform in the long room, glass round its free edges.
  const platform = nextId('floor')
  doc = { ...doc, floors: { ...doc.floors }, railings: { ...doc.railings } }
  doc.floors[platform] = { id: platform, levelId: g, nodes: rect(5.5, 1.6, 7.5, 3.5), finish: DEFAULT_FINISH.floor('stone'), height: 1.2, sideFinish: DEFAULT_FINISH.wall('sand') }
  for (const railing of freeEdgeRailings(doc, { kind: 'floor', id: platform }, () => nextId('railing'))) doc.railings[railing.id] = { ...railing, kind: 'glass' }
  return doc
}

/** The face of a wall that looks away from the middle of the house (the origin): its outside. */
function outsideSide(doc: HouseDoc, wallId: Id): Side {
  const wall = doc.walls[wallId]
  const n = leftNormalAt(wall, arcLength(wall) / 2)
  const mid = { x: (wall.a.x + wall.b.x) / 2, z: (wall.a.z + wall.b.z) / 2 }
  return n.x * mid.x + n.z * mid.z > 0 ? 'left' : 'right'
}

/** The face of a wall that looks in towards the middle of the house: the other one from its outside. */
function insideSide(doc: HouseDoc, wallId: Id): Side {
  return outsideSide(doc, wallId) === 'left' ? 'right' : 'left'
}

/** The position along a wall (0..1 from its a end) of a point `dist` metres in from `corner`, one of the wall's ends. */
function alongFrom(doc: HouseDoc, wallId: Id, corner: Vec2, dist: number): number {
  const wall = doc.walls[wallId]
  if (!samePoint(wall.a, corner) && !samePoint(wall.b, corner)) throw new Error(`wall ${wallId} does not end at ${corner.x},${corner.z}`)
  const length = arcLength(wall)
  return (samePoint(wall.a, corner) ? dist : length - dist) / length
}

/** A layer on one face of a wall (SPEC v16 rules 12-13). */
function facade(doc: HouseDoc, wallId: Id, side: Side, layer: Facade): void {
  const wall = doc.walls[wallId]
  const sides: Partial<Record<Side, Facade>> = { ...wall.facade }
  sides[side] = layer
  wall.facade = sides
}

/** Two overlapping solid boxes, one join: they draw as one solid (SPEC v16 rule 16). */
function planter(doc: HouseDoc, levelId: Id): void {
  const join = nextId('join')
  const parts: [Vec2, FreeShape['size']][] = [
    [{ x: -5, z: 6 }, { x: 3, y: 0.6, z: 1.2 }],
    [{ x: -4.2, z: 6 }, { x: 1.2, y: 0.9, z: 2.4 }],
  ]
  for (const [at, size] of parts) {
    const id = nextId('shape')
    doc.shapes[id] = { id, levelId, join, kind: 'box', mode: 'solid', at, lift: 0, size, rotation: { yaw: 0, pitch: 0, roll: 0 }, finish: DEFAULT_FINISH.wall('sage') }
  }
}

/**
 * v16 (SPEC v16): a 10 × 7 m box under a flat roof. On the front (z = 3.5, the corner at x = 5): an arched door in the
 * middle, an arched glass window with 2 × 2 panes, a round glass window, and a corner window at the corner whose twin
 * is on the right wall. Louvres up the outside of the right wall, boards up the outside of the back wall. In the garden
 * (z = 9) a curved wall with a door and a bare hole, and a planter of two joined boxes.
 * Then (SPEC v16 rules 6, 7, 12, 13): a screen on the outside of the left wall with an arched double door in it, horizontal
 * louvres inside the back wall, and on the curved wall an arched glass window (2 × 2 panes) and a round glass window.
 */
function v16House(): HouseDoc {
  let doc = emptyDoc()
  const g = doc.levels[0].id
  const box = rect(-5, -3.5, 5, 3.5)
  doc = walls(doc, loop(box), g)
  const corner = { x: 5, z: 3.5 }
  const front = wallBetween(doc, g, box[2], box[3])
  const right = wallBetween(doc, g, box[1], box[2])
  opening(doc, front, 'door', alongFrom(doc, front, corner, 5), { shape: 'arch', width: 1, height: 2.4, sill: 0 })
  opening(doc, front, 'windowSmall', alongFrom(doc, front, corner, 3), { shape: 'arch', width: 1.2, height: 1.6, sill: 0.9, style: 'classic', panes: { across: 2, down: 2 } })
  opening(doc, front, 'windowSmall', alongFrom(doc, front, corner, 7.5), { shape: 'round', width: 0.9, height: 0.9, sill: 1.4, style: 'modern' })
  // The corner window: each opening ends at the corner, both glass, the same sill, head and depth side.
  const corners = { width: 1.5, height: 1.5, sill: 0.9, style: 'modern' as const }
  opening(doc, front, 'windowSmall', alongFrom(doc, front, corner, 0.75), corners)
  opening(doc, right, 'windowSmall', alongFrom(doc, right, corner, 0.75), corners)
  facade(doc, right, outsideSide(doc, right), { kind: 'louvreV', gap: 0.05, depth: 0.1, size: 0.05, spacing: 0.15, finish: DEFAULT_FINISH.frame('classic') })
  const back = wallBetween(doc, g, box[0], box[1])
  facade(doc, back, outsideSide(doc, back), { kind: 'boards', gap: 0.05, depth: 0.04, size: 0.15, spacing: 0.2, finish: DEFAULT_FINISH.leaf() })

  // The garden: a curved wall with a door and a bare hole.
  doc = walls(doc, [[{ x: -8, z: 9 }, { x: 8, z: 9 }, 0.8]], g)
  const wall = Object.values(doc.walls).find((w) => w.bulge !== 0)!
  opening(doc, wall.id, 'door', 0.3)
  opening(doc, wall.id, 'windowSmall', 0.7, { fill: 'none', width: 0.9, height: 1.5, sill: 0 })

  planter(doc, g)
  roof(doc, g, box, 'flat', 0.6)

  // The left wall: a screen on its outside face, and an arched double door in the middle of it (the screen skips the door).
  const left = wallBetween(doc, g, box[3], box[0])
  facade(doc, left, outsideSide(doc, left), { kind: 'screen', gap: 0.05, depth: 0.1, size: 0.03, spacing: 0.15, finish: DEFAULT_FINISH.frame('modern') })
  opening(doc, left, 'doubleDoor', 0.5, { shape: 'arch', height: 2.4 })
  // Horizontal louvres on the inside face of the back wall, the side the boards are not on.
  facade(doc, back, insideSide(doc, back), { kind: 'louvreH', gap: 0.05, depth: 0.08, size: 0.05, spacing: 0.15, finish: DEFAULT_FINISH.frame('classic') })
  // The garden wall's added windows, between its door and its bare hole.
  opening(doc, wall.id, 'windowSmall', 0.5, { shape: 'arch', width: 1.2, height: 1.6, sill: 0.9, panes: { across: 2, down: 2 } })
  opening(doc, wall.id, 'windowSmall', 0.9, { shape: 'round', width: 0.9, height: 0.9, sill: 1.4, style: 'modern' })
  return doc
}

/**
 * v17 (SPEC v17): three small houses on the lot, each showing a v17 feature. The lot is ±12 m, so they sit inside it.
 * A (10 × 7 m): an inner wall across it, low (1.1 m), and a second low wall (0.9 m) running off the bottom wall to it;
 * a mansard with a gable dormer on its steep lower slope and a shed dormer on the same slope, nearer the eave; a door,
 * windows and a niche.
 * B (8 × 6 m): a gable roof with beams, a gable dormer, and a shelf on the side wall.
 * C (6 × 5 m): a gable roof with a flat ceiling in wood.
 */
function v17House(): HouseDoc {
  let doc = emptyDoc()
  const g = doc.levels[0].id
  // A: the box, then the inner wall and the low wall off the bottom wall (the T junctions split the walls they meet).
  const a = rect(-11, -6, -1, 1)
  doc = walls(doc, loop(a), g)
  doc = walls(doc, [[{ x: -11, z: -2.5 }, { x: -1, z: -2.5 }]], g)
  doc = walls(doc, [[{ x: -5, z: -6 }, { x: -5, z: -2.5 }]], g)
  for (const wall of Object.values(doc.walls)) {
    if (wall.a.z === -2.5 && wall.b.z === -2.5) doc.walls[wall.id].low = 1.1
    if (wall.a.x === -5 && wall.b.x === -5) doc.walls[wall.id].low = 0.9
  }
  const back = wallBetween(doc, g, a[2], a[3])
  opening(doc, back, 'door', 0.5)
  opening(doc, wallBetween(doc, g, { x: -5, z: -6 }, { x: -1, z: -6 }), 'windowSmall', 0.5)
  opening(doc, wallBetween(doc, g, { x: -11, z: -6 }, { x: -11, z: -2.5 }), 'windowTall', 0.5)
  // A niche in the back wall, its sill at 0.9 m, cut from the inside.
  const niche = wallPresetShape(doc, { wallId: back, along: 8, y: 1.2, side: insideSide(doc, back), point: { x: -9, z: 0.9 } }, nextId('shape'), 'niche')
  if (!niche) throw new Error('v17 house A: no niche')
  doc.shapes[niche.id] = niche
  // The roof: a mansard, with a gable dormer on the steep lower slope and a shed on the same slope, nearer the eave.
  const mansard = roof(doc, g, a, 'mansard', 0.1, 70)
  doc.roofs[mansard] = { ...doc.roofs[mansard], breakHeight: 1.8, pitchDegUpper: 20 }
  const gable = fitDormer(doc.roofs[mansard], newDormer(doc, doc.roofs[mansard], { x: -6, z: -4.8 }, nextId('dormer')))
  if (!gable) throw new Error('v17 house A: the gable dormer does not fit')
  const withGable = { ...doc.roofs[mansard], dormers: [gable] }
  const shed = fitDormer(withGable, { ...newDormer(doc, withGable, { x: -9, z: -5.7 }, nextId('dormer')), style: 'shed', pitchDeg: 10, width: 1, frontHeight: 0.6 })
  if (!shed) throw new Error('v17 house A: the shed dormer does not fit')
  doc.roofs[mansard] = { ...withGable, dormers: [gable, shed] }

  // B: a gable with beams, a gable dormer, and a shelf on its side wall.
  const b = rect(1, -6, 9, 0)
  doc = walls(doc, loop(b), g)
  opening(doc, wallBetween(doc, g, b[0], b[1]), 'windowSmall', 0.5)
  const side = wallBetween(doc, g, b[1], b[2])
  const shelf = wallPresetShape(doc, { wallId: side, along: 3, y: 1.2, side: insideSide(doc, side), point: { x: 9, z: -3 } }, nextId('shape'), 'shelf')
  if (!shelf) throw new Error('v17 house B: no shelf')
  // The preset's shelf is SHELF.thickness (4 cm), under the 5 cm a saved shape may be; saved shapes load at 5 cm, so this one is 5 cm.
  doc.shapes[shelf.id] = { ...shelf, size: { ...shelf.size, y: SHAPE_SIZE_MIN } }
  const beamed = roof(doc, g, b, 'gable', 0.3, 35)
  doc.roofs[beamed] = { ...doc.roofs[beamed], beams: { spacing: 0.6, size: 0.08, finish: DEFAULT_FINISH.leaf() } }
  const dormer = fitDormer(doc.roofs[beamed], newDormer(doc, doc.roofs[beamed], { x: 5, z: -4.5 }, nextId('dormer')))
  if (!dormer) throw new Error('v17 house B: the dormer does not fit')
  doc.roofs[beamed] = { ...doc.roofs[beamed], dormers: [dormer] }

  // C: a gable with a flat ceiling in wood.
  const c = rect(1, 2, 7, 7)
  doc = walls(doc, loop(c), g)
  opening(doc, wallBetween(doc, g, c[0], c[1]), 'windowSmall', 0.5)
  const ceiled = roof(doc, g, c, 'gable', 0.3, 35)
  doc.roofs[ceiled] = { ...doc.roofs[ceiled], ceiling: 'flat', ceilingFinish: { kind: 'wood', color: '#b98a5e' } }
  return doc
}

/** The wall of that level running through point p (not at its end), and where along it p is, 0..1 from its a end. */
function wallThrough(doc: HouseDoc, levelId: Id, p: Vec2): { id: Id; along: number } {
  for (const wall of Object.values(doc.walls)) {
    if (wall.levelId !== levelId) continue
    const [dx, dz] = [wall.b.x - wall.a.x, wall.b.z - wall.a.z]
    const t = ((p.x - wall.a.x) * dx + (p.z - wall.a.z) * dz) / (dx * dx + dz * dz)
    if (t <= 0 || t >= 1) continue
    if (Math.hypot(wall.a.x + t * dx - p.x, wall.a.z + t * dz - p.z) < 1e-6) return { id: wall.id, along: t }
  }
  throw new Error(`no wall through ${p.x},${p.z}`)
}

/** A door (sill 0) in the wall through p, its middle at p. */
function doorAt(doc: HouseDoc, levelId: Id, p: Vec2): void {
  const { id, along } = wallThrough(doc, levelId, p)
  opening(doc, id, 'door', along)
}

/** A piece of furniture at a catalogue size, its body centred on `at`, with an id from the counter (so a rebuilt house is the same). */
function furniture(doc: HouseDoc, levelId: Id, kind: FurnitureKind, at: Vec2, rotationDeg: number, patch: Partial<Furniture> = {}): void {
  const piece = { ...newFurniture(kind, at, levelId, rotationDeg), id: nextId('furniture'), ...patch }
  doc.furniture[piece.id] = piece
}

/**
 * v18 (SPEC v18): a furnished flat on one level, 10 × 8 m under a flat roof, inside the lot. Rooms are the bedroom (north
 * west), the bathroom (south west), the kitchen-dining (north east) and the living room (south east), with a door between
 * each pair that meets and the front door in the living room. Every piece's back is flush with its wall's inner face
 * (the walls are 15 cm, so the face is 7.5 cm from the wall line); the rotation is the piece's own, where +z is its front.
 * The rooms are clean on Clearances: no body or zone is red. Pieces: the bed, bedside tables, wardrobe; the WC, basin,
 * shower, washing machine; the kitchen run (sink and hob marks) with its wall cabinet and fridge; a 6-seat table with six
 * chairs (one at 30°); the 3-seat sofa in a fabric colour, a mirrored L-sofa, the coffee table, the TV unit and the bookshelf.
 */
function v18House(): HouseDoc {
  let doc = emptyDoc()
  const g = doc.levels[0].id
  const box = rect(-5, -4, 5, 4)
  doc = walls(doc, loop(box), g)
  // The long partition first; the two that end on it split it at their ends (T junctions).
  doc = walls(doc, [[{ x: -0.5, z: -4 }, { x: -0.5, z: 4 }]], g)
  doc = walls(doc, [[{ x: -5, z: 0.5 }, { x: -0.5, z: 0.5 }]], g)
  doc = walls(doc, [[{ x: -0.5, z: -0.5 }, { x: 5, z: -0.5 }]], g)
  // Doors: bedroom to kitchen-dining, bathroom to living, kitchen-dining to living, and the front door.
  doorAt(doc, g, { x: -0.5, z: -1.6 })
  doorAt(doc, g, { x: -0.5, z: 3.5 })
  doorAt(doc, g, { x: 4.3, z: -0.5 })
  doorAt(doc, g, { x: 2, z: 4 })
  roof(doc, g, box, 'flat', 0.3)

  // Bedroom: the queen bed's head against the west wall, a bedside table either side of it, the wardrobe on the north wall.
  furniture(doc, g, 'bed-queen', { x: -3.925, z: -1.75 }, 270)
  furniture(doc, g, 'bedside-table', { x: -4.725, z: -2.975 }, 270)
  furniture(doc, g, 'bedside-table', { x: -4.725, z: -0.525 }, 270)
  furniture(doc, g, 'wardrobe', { x: -1.9, z: -3.625 }, 0)
  // Bathroom: the shower in the north west corner, the basin on the west wall, the WC on the south wall (nothing in front
  // of it within 0.61 m), the washing machine on the north wall.
  furniture(doc, g, 'shower', { x: -4.475, z: 1.025 }, 270)
  furniture(doc, g, 'basin', { x: -4.7, z: 2.6 }, 270)
  furniture(doc, g, 'wc', { x: -3, z: 3.575 }, 180)
  furniture(doc, g, 'washing-machine', { x: -2.6, z: 0.875 }, 0)
  // Kitchen-dining: the fridge butted to the partition, the 3.0 m run with its sink and hob, the wall cabinet over it.
  furniture(doc, g, 'fridge', { x: -0.075, z: -3.575 }, 0)
  furniture(doc, g, 'kitchen-run', { x: 1.775, z: -3.625 }, 0, { width: 3, marks: [{ kind: 'sink', at: 0.9 }, { kind: 'hob', at: 2 }] })
  furniture(doc, g, 'wall-cabinet', { x: 1.775, z: -3.75 }, 0, { width: 2.4 })
  furniture(doc, g, 'dining-table-6', { x: 2.3, z: -1.95 }, 0)
  for (const x of [1.6, 2.3]) {
    furniture(doc, g, 'dining-chair', { x, z: -2.75 }, 0)
    furniture(doc, g, 'dining-chair', { x, z: -1.25 }, 180)
  }
  furniture(doc, g, 'dining-chair', { x: 3, z: -2.75 }, 30)
  furniture(doc, g, 'dining-chair', { x: 3, z: -1.25 }, 180)
  // Living: the mirrored L-sofa on the west partition, the 3-seat sofa on the north wall in a fabric colour, the coffee table
  // in front of it, the TV unit on the east wall and the bookshelf beside it.
  furniture(doc, g, 'sofa-l', { x: 0.375, z: 1.7 }, 270, { mirrored: true })
  furniture(doc, g, 'sofa-3', { x: 2.7, z: 0.025 }, 0, { finish: { kind: 'painted', color: '#7d8c7a' } })
  furniture(doc, g, 'coffee-table', { x: 2.7, z: 1.25 }, 0)
  furniture(doc, g, 'tv-unit', { x: 4.7, z: 1.5 }, 90)
  furniture(doc, g, 'bookshelf', { x: 4.75, z: 3.3 }, 90)
  return doc
}

/**
 * v19 (SPEC v19 rules 5-9): a small single-storey house on a 30 x 40 m lot, its back wall at z = 18, so it fits only a
 * lot deeper than the old 24 m. Outside it: a sunk water pool with one bent edge (height -1.2), a lawn with one bent
 * edge, a paving slab before the front door, a deck at +0.3 beside the west wall; a picket fence along the lot's back
 * edge (z = -20), a wire fence along part of its east side (x = 15); a tree, a small tree, two shrubs and a planter.
 * The flat roof has a parapet on its free edges, as the roof card's button puts it.
 */
function v19House(): HouseDoc {
  let doc = emptyDoc()
  doc.lot = { w: 30, d: 40 }
  const g = doc.levels[0].id
  const box = rect(-4, 10, 4, 18)
  doc = walls(doc, loop(box), g)
  opening(doc, wallBetween(doc, g, box[0], box[1]), 'door', 0.5)
  opening(doc, wallBetween(doc, g, box[1], box[2]), 'windowSmall', 0.5)
  // No overhang: a parapet is read at the roof's edge, and an overhang would put the slab's underside there.
  const roofId = roof(doc, g, box, 'flat', 0)
  // A new doc before the railings are placed, as a commit makes.
  doc = { ...doc, railings: { ...doc.railings } }
  for (const railing of freeEdgeRailings(doc, { kind: 'roof', id: roofId }, () => nextId('railing'))) doc.railings[railing.id] = railing

  // The ground: a sunk pool with a bent back edge, a lawn with a bent east edge, paving before the door, a deck.
  doc = { ...doc, floors: { ...doc.floors } }
  const floor = (nodes: Vec2[], finish: FloorShape['finish'], height: number, bulges?: number[]): void => {
    const id = nextId('floor')
    doc.floors[id] = { id, levelId: g, nodes, ...(bulges ? { bulges } : {}), finish, height, sideFinish: DEFAULT_FINISH.wall('sand') }
  }
  floor(rect(-12, -12, -6, -6), DEFAULT_FINISH.floor('water'), -1.2, [0.8, 0, 0, 0])
  floor(rect(4, -12, 12, -4), DEFAULT_FINISH.floor('lawn'), 0, [0, 0.6, 0, 0])
  floor(rect(-2, 4, 2, 8), DEFAULT_FINISH.floor('paving'), 0)
  floor(rect(-9, 12, -5, 16), DEFAULT_FINISH.floor('deck'), 0.3)

  // The fences: a picket along the back edge, a wire fence along part of the east side.
  doc = { ...doc, railings: { ...doc.railings } }
  const fence = (kind: Railing['kind'], nodes: Vec2[]): void => {
    const id = nextId('railing')
    doc.railings[id] = railingOf(id, g, nodes, kind, 0, 1.2)
  }
  fence('picket', [{ x: -10, z: -20 }, { x: 10, z: -20 }])
  fence('wire', [{ x: 15, z: -8 }, { x: 15, z: 8 }])

  // The plants: a tree and a small tree, two shrubs by the east wall, a planter by the front door.
  furniture(doc, g, 'tree', { x: -10, z: 2 }, 0)
  furniture(doc, g, 'small-tree', { x: 8, z: 2 }, 0)
  furniture(doc, g, 'shrub', { x: 6, z: 10 }, 0)
  furniture(doc, g, 'shrub', { x: 6, z: 13 }, 0)
  furniture(doc, g, 'planter', { x: 2.5, z: 9.2 }, 0)
  return doc
}

/**
 * v21 (SPEC v21 rule U4): one storey with each kind of glass, on a lot the 24 m square fits. A glass-block wall on the
 * front, with plants inside behind it; a bronze clear wall on the west, 6 panes across and 3 down, with the pond outside
 * it; a ribbed window on the east; a frosted window on the north, and a door beside it; a raised deck on the east with a
 * hammered glass railing.
 */
function v21House(): HouseDoc {
  let doc = emptyDoc()
  doc.lot = { w: 24, d: 24 }
  const g = doc.levels[0].id
  const box = rect(-4, -4, 4, 4)
  doc = walls(doc, loop(box), g)
  opening(doc, wallBetween(doc, g, box[0], box[1]), 'glassWall', 0.5, {
    height: WALL_HEIGHT,
    width: 6,
    panes: { across: 1, down: 1 },
    glass: { pattern: 'blocks', size: 0.19, tint: 'clear', roughness: 0 },
  })
  opening(doc, wallBetween(doc, g, box[3], box[0]), 'glassWall', 0.5, {
    height: WALL_HEIGHT,
    width: 6,
    panes: { across: 6, down: 3 },
    glass: { pattern: 'none', size: 0.03, tint: 'bronze', roughness: 0 },
  })
  opening(doc, wallBetween(doc, g, box[1], box[2]), 'windowSmall', 0.2, { glass: { pattern: 'ribs', size: 0.02, tint: 'clear', roughness: 0 } })
  opening(doc, wallBetween(doc, g, box[2], box[3]), 'windowSmall', 0.5, { glass: { pattern: 'none', size: 0.03, tint: 'clear', roughness: 0.6 } })
  opening(doc, wallBetween(doc, g, box[2], box[3]), 'door', 0.8)
  // No overhang, as v19: the roof's edge is the wall's top.
  roof(doc, g, box, 'flat', 0)

  doc = { ...doc, floors: { ...doc.floors }, railings: { ...doc.railings } }
  const floor = (nodes: Vec2[], finish: FloorShape['finish'], height: number): Id => {
    const id = nextId('floor')
    doc.floors[id] = { id, levelId: g, nodes, finish, height, sideFinish: DEFAULT_FINISH.wall('sand') }
    return id
  }
  // The pond outside the west wall, sunk, so the bronze glass shows water.
  floor(rect(-12, -3, -6, 3), DEFAULT_FINISH.floor('water'), -1.2)
  // The raised deck east of the house, clear of the ribbed window.
  const deck = floor(rect(4, -1, 10, 4), DEFAULT_FINISH.floor('deck'), 0.9)
  // A railing on each free edge of the deck, in hammered glass.
  for (const railing of freeEdgeRailings(doc, { kind: 'floor', id: deck }, () => nextId('railing'))) {
    doc.railings[railing.id] = { ...railing, kind: 'glass', glass: { pattern: 'hammered', size: 0.05, tint: 'clear', roughness: 0 } }
  }

  // The plants inside, behind the glass-block wall.
  furniture(doc, g, 'shrub', { x: -2.5, z: -2.8 }, 0)
  furniture(doc, g, 'shrub', { x: 2.5, z: -2.8 }, 0)
  furniture(doc, g, 'planter', { x: 0, z: -2.6 }, 0)
  return doc
}

/**
 * v21 lights (SPEC v21 L9): two rooms under a flat roof, one of each light fixture. The bedroom (west) has a double bed
 * against the west wall, a bedside table beside it with a table lamp on its top, and a ceiling light over the bed; the
 * dining room (east) a 4-seat table with a pendant over it, a wall light on the east wall and a floor lamp in a corner.
 * A door in the partition and a front door into the dining room.
 */
function v21LightsHouse(): HouseDoc {
  let doc = emptyDoc()
  const g = doc.levels[0].id
  const box = rect(-4, -3, 4, 3)
  doc = walls(doc, loop(box), g)
  doc = walls(doc, [[{ x: 0, z: -3 }, { x: 0, z: 3 }]], g)
  doorAt(doc, g, { x: 0, z: 2 })
  doorAt(doc, g, { x: 2, z: 3 })
  roof(doc, g, box, 'flat', 0)

  // Bedroom: the bed's head on the west wall's inner face (x -3.925), the bedside table beside it, the lamp on its top.
  furniture(doc, g, 'bed-double', { x: -2.925, z: 0 }, 270)
  furniture(doc, g, 'bedside-table', { x: -3.725, z: -0.875 }, 270)
  furniture(doc, g, 'table-lamp', { x: -3.725, z: -0.875 }, 270, { base: 0.5 })
  furniture(doc, g, 'ceiling-light', { x: -2.4, z: 0 }, 0)
  // Dining: the table in the middle, the pendant over it, the wall light on the east wall, the floor lamp in its corner.
  furniture(doc, g, 'dining-table-4', { x: 2, z: 0 }, 0)
  furniture(doc, g, 'pendant', { x: 2, z: 0 }, 0)
  furniture(doc, g, 'wall-light', { x: 3.865, z: 0 }, 90)
  furniture(doc, g, 'floor-lamp', { x: 3.6, z: -2.6 }, 0)
  return doc
}

/**
 * v23 (SPEC v23 D3): a small house on a 24 m lot at a street corner (the top and right sides), with the street's seed and a
 * wind from the south-west. Two rooms under a gable roof: a door in the partition, the front door and a window on each
 * side wall.
 */
function v23StreetHouse(): HouseDoc {
  let doc = emptyDoc()
  doc.lot = { w: 24, d: 24 }
  doc.site = { ...doc.site, context: { streets: ['top', 'right'], seed: 23, wind: 225 } }
  const g = doc.levels[0].id
  const box = rect(-4, -3, 4, 3)
  doc = walls(doc, loop(box), g)
  doc = walls(doc, [[{ x: 0, z: -3 }, { x: 0, z: 3 }]], g)
  doorAt(doc, g, { x: 0, z: 2 })
  doorAt(doc, g, { x: 2, z: 3 })
  opening(doc, wallBetween(doc, g, box[1], box[2]), 'windowSmall', 0.5)
  opening(doc, wallBetween(doc, g, box[3], box[0]), 'windowSmall', 0.5)
  roof(doc, g, box, 'gable', 0)
  return doc
}

/**
 * v24e (SPEC v24 24e): the Optical Glass House (Hiroshi Nakamura & NAP, Hiroshima 2012), built from the coordinate table
 * in reference/optical-glass-house.md. The table's x runs from the back outer wall (0) to the street (23.0, the glass
 * screen) and z from the entrance side (0) to the far long side (8.9); the plan is X = x - 11.5, Z = z - 4.45, so the
 * street is on +X. Outer walls stand with their centre lines on the table's outer faces, 0.2 m thick; inner walls stand
 * midway between the faces of the rooms either side, 0.12 m thick; both on a 0.05 m grid.
 * Ground: the rooms of the table, the street screen a ground wall hung at 2.3 m up to the top level's top (10.9 m), the
 * car room's 5.4 m door behind it at x = 22.0 and the porch open under it. Level 1: the garden court (its lawn the
 * room's finish, so the skylight's void still cuts it), the water-basin skylight (a void with a glass floor over it),
 * the curtain line as a wall with one bare opening, the inner glass-block wall by the stair, the back gardens. Level 2:
 * the house from x = 3.15 to 16.2, the court open to the sky through a void, the Olive court without a roof.
 */
function opticalGlassHouse(): HouseDoc {
  let doc = emptyDoc()
  doc.lot = { w: 23.5, d: 10.5 }
  doc.site = { latitude: 34.4, north: 339, context: { streets: ['right'], seed: 2012, wind: 0 } }
  const g = doc.levels[0].id
  doc.levels[0].height = 3.3
  const one = nextId('level')
  const two = nextId('level')
  // No bases: the floors land at 0, 3.5 and 7.0 and the stack's top is 10.9, the screen's top.
  doc.levels.push({ id: one, height: 3.3 }, { id: two, height: 3.9 })

  /** A point of the table (x from the back wall, z from the entrance side) on the plan, on the 0.05 m grid. */
  const P = (x: number, z: number): Vec2 => ({ x: Math.round((x - 11.5) * 20) / 20 + 0, z: Math.round((z - 4.45) * 20) / 20 + 0 })
  /** A wall of the table along z (constant x) or along x (constant z). */
  const alongZ = (x: number, z0: number, z1: number): Segment => [P(x, z0), P(x, z1)]
  const alongX = (z: number, x0: number, x1: number): Segment => [P(x0, z), P(x1, z)]
  const OUTER = 0.2
  const INNER = 0.12
  /** Every wall of the level its thickness: outer on the given lines (constant x or z of the table), inner elsewhere. */
  const thicken = (levelId: Id, outerX: number[], outerZ: number[]) => {
    for (const wall of Object.values(doc.walls)) {
      if (wall.levelId !== levelId || wall.base !== undefined) continue
      const onX = wall.a.x === wall.b.x && outerX.some((x) => P(x, 0).x === wall.a.x)
      const onZ = wall.a.z === wall.b.z && outerZ.some((z) => P(0, z).z === wall.a.z)
      wall.thickness = onX || onZ ? OUTER : INNER
    }
  }
  const glassBlocks = { pattern: 'blocks' as const, size: 0.03, tint: 'clear' as const, roughness: 0, block: { w: 0.235, h: 0.05, joint: 0.006 } }
  /** A door (or another preset) with its middle at the table point, in the wall through it. */
  const at = (levelId: Id, x: number, z: number, preset: OpeningPreset = 'door', patch: Partial<HouseDoc['openings'][Id]> = {}) => {
    const { id, along } = wallThrough(doc, levelId, P(x, z))
    opening(doc, id, preset, along, patch)
  }

  // Ground. The outline, the screen on x = 23 (hung below), then the long lines and the short walls that end on them.
  doc = walls(doc, loop([P(0, 0), P(23, 0), P(23, 8.9), P(0, 8.9)]), g)
  doc = walls(doc, [alongX(2.85, 5.75, 22), alongX(4.2, 0, 13.85), alongZ(16.25, 0, 8.9)], g)
  doc = walls(doc, [
    alongZ(3.15, 0, 4.2), // S.monadelpha garden | tatami room
    alongZ(5.75, 0, 4.2), // tatami room | hall, lift, corridor
    alongX(1.35, 5.75, 7.65), // over the lift
    alongZ(7.65, 1.35, 2.85), // lift | hall
    alongZ(9.15, 4.2, 8.9), // hobby room | WC, washroom, bathroom
    alongZ(11.25, 4.2, 8.9), // bathroom | bedroom
    alongZ(13.85, 2.85, 8.9), // corridor, bedroom | shoe room
    alongZ(20.5, 0, 2.85), // entrance | porch
    alongZ(22, 2.85, 8.9), // car room | street, behind the screen
  ], g)
  // The ground store under the ground stair's flights: low walls under the landing (1.5 m) and the second flight (1.9 m),
  // then the full wall on x = 9.15 from z 2.0 to the corridor wall, where the flight is high enough to stand over it.
  doc = walls(doc, [alongX(1.35, 7.65, 9.15), alongZ(9.15, 1.35, 2.0), alongZ(9.15, 2.0, 2.85)], g)
  doc.walls[wallBetween(doc, g, P(7.65, 1.35), P(9.15, 1.35))].low = 1.5
  doc.walls[wallBetween(doc, g, P(9.15, 1.35), P(9.15, 2.0))].low = 1.9
  const screen = wallBetween(doc, g, P(23, 0), P(23, 8.9))
  // The screen hangs from 2.3 m to the top of level 2 (10.9 m) and keeps the default 0.15 m body (thicken skips it).
  doc.walls[screen].base = 2.3
  doc.walls[screen].heightTo = two
  thicken(g, [0, 20.5, 22], [0, 8.9])
  opening(doc, screen, 'glassWall', 0.5, { width: 8.6, height: 8.6, sill: 0, style: 'modern', frame: DEFAULT_FINISH.frame('modern'), panes: { across: 1, down: 1 }, glass: glassBlocks })
  // The garage door, wood, behind the screen.
  opening(doc, wallBetween(doc, g, P(22, 2.85), P(22, 8.9)), 'doubleDoor', 0.5, { width: 5.4, height: 2.2 })
  at(g, 20.5, 1.45) // the entrance door, from the porch
  at(g, 16.25, 1.45) // entrance | hall
  at(g, 16.25, 5.5) // car room | shoe room
  at(g, 13.85, 3.5) // corridor | shoe room
  at(g, 10.5, 2.85) // hall | corridor
  at(g, 8.4, 2.85) // corridor | store
  at(g, 6.7, 2.85) // corridor | lift
  at(g, 5.75, 3.5) // corridor | tatami room
  at(g, 7, 4.2) // corridor | hobby room
  at(g, 10.2, 4.2) // corridor | WC, washroom, bathroom
  at(g, 12.5, 4.2) // corridor | bedroom
  at(g, 3.15, 2.1, 'glassWall', { width: 2.4, height: 2.4, panes: { across: 2, down: 1 } }) // tatami room onto the garden
  at(g, 0, 6.55, 'windowTall') // hobby room, the back wall
  at(g, 1.6, 4.2, 'windowSmall') // hobby room onto the garden
  at(g, 12.55, 8.9, 'windowSmall') // bedroom, the far side

  // Level 1: the outline but the screen's line (the screen rises through it), the garden wall, the curtain line.
  doc = walls(doc, [alongX(0, 23, 0), alongZ(0, 0, 8.9), alongX(8.9, 0, 23)], one)
  doc = walls(doc, [alongZ(3.15, 0, 8.9), alongZ(16.2, 0, 8.9)], one)
  doc = walls(doc, [
    alongX(3.7, 0, 3.15), // S.monadelpha garden | Ivy garden
    alongZ(5.75, 0, 4.3), // store | lift
    alongX(4.3, 3.15, 5.75), // store | kitchen
    alongX(1.35, 5.75, 7.65), // the lift shaft
    alongZ(7.65, 1.35, 2.85),
    alongX(2.85, 5.75, 7.65),
    alongZ(11.85, 0, 4.3), // the inner Optical Glass Wall, free at its z = 4.3 end
  ], one)
  thicken(one, [0, 3.15], [0, 8.9])
  // The metal curtain's line: a wall with one bare opening across it (the curtain itself is not modelled).
  opening(doc, wallBetween(doc, one, P(16.2, 0), P(16.2, 8.9)), 'door', 0.5, { fill: 'none', width: 8.7, height: 3, sill: 0 })
  const glassWall = wallBetween(doc, one, P(11.85, 0), P(11.85, 4.3))
  opening(doc, glassWall, 'glassWall', 0.5, { width: 4.1, height: 3.3, sill: 0, style: 'modern', frame: DEFAULT_FINISH.frame('modern'), panes: { across: 1, down: 1 }, glass: glassBlocks })
  at(one, 4.45, 4.3) // kitchen | store
  at(one, 6.7, 2.85) // the lift
  at(one, 3.15, 6.6, 'glassWall', { width: 3, height: 2.6, panes: { across: 3, down: 1 } }) // kitchen onto the Ivy garden

  // Level 2: the house from x = 3.15 to 16.2 and the court's side walls, up to 10.9 m like the screen.
  doc = walls(doc, [alongX(0, 3.15, 23), alongZ(3.15, 0, 8.9), alongX(8.9, 3.15, 23)], two)
  doc = walls(doc, [alongZ(16.2, 0, 8.9), alongX(4.2, 3.15, 16.2), alongZ(5.75, 0, 8.9)], two)
  doc = walls(doc, [
    alongZ(7.85, 4.2, 8.9), // washroom and bathroom | laundry, sauna
    alongZ(9.45, 4.2, 8.9), // laundry, sauna | WC and closet
    alongZ(11.7, 4.2, 8.9), // WC and closet | main bedroom
    alongZ(12.95, 0, 4.2), // stair, corridor | children's room 2
    alongX(1.35, 5.75, 7.65), // the lift shaft
    alongZ(7.65, 1.35, 2.85),
    alongX(2.85, 5.75, 7.65),
  ], two)
  thicken(two, [3.15, 16.2], [0, 8.9])
  at(two, 6.7, 2.85) // the lift
  at(two, 5.75, 3.5) // corridor | children's room 1
  at(two, 12.95, 3.5) // corridor | children's room 2
  at(two, 6.8, 4.2) // corridor | washroom and bathroom
  at(two, 8.65, 4.2) // corridor | laundry, sauna
  at(two, 10.6, 4.2) // corridor | WC and closet
  at(two, 12.3, 4.2) // corridor | main bedroom
  at(two, 5.75, 6.55) // washroom | Olive court
  at(two, 3.15, 2.1, 'windowTall') // children's room 1, the back wall
  at(two, 4.45, 4.2, 'windowSmall') // children's room 1 onto the Olive court
  at(two, 16.2, 2.1, 'glassWall', { width: 3, height: 2.6, panes: { across: 3, down: 1 } }) // children's room 2 onto the court
  at(two, 16.2, 6.55, 'glassWall', { width: 3.6, height: 2.6, panes: { across: 3, down: 1 } }) // main bedroom onto the court
  at(two, 13.85, 8.9, 'windowSmall') // main bedroom, the far side

  // The voids: the S.monadelpha garden open from the ground up, the skylight, the lift shaft, the court open to the sky.
  const hole = (levelId: Id, x0: number, z0: number, x1: number, z1: number) => {
    const id = nextId('void')
    const [a, b] = [P(x0, z0), P(x1, z1)]
    doc.voids[id] = { id, levelId, nodes: rect(a.x, a.z, b.x, b.z), railing: false, railingFinish: DEFAULT_FINISH.steel() }
  }
  hole(one, 0.1, 0.1, 3.05, 3.6)
  hole(one, 16.8, 0.7, 19.4, 2.35)
  hole(one, 5.85, 1.45, 7.55, 2.75)
  hole(two, 5.85, 1.45, 7.55, 2.75)
  hole(two, 16.3, 0.1, 22.9, 8.8)
  // The water-basin skylight's glass, over its void (the water is not modelled).
  const skylight = nextId('floor')
  const [s0, s1] = [P(16.8, 0.7), P(19.4, 2.35)]
  doc.floors[skylight] = { id: skylight, levelId: one, nodes: rect(s0.x, s0.z, s1.x, s1.z), finish: DEFAULT_FINISH.floor('glass'), height: 0, sideFinish: DEFAULT_FINISH.wall() }

  // Lawn as the rooms' own finish (a drawn lawn is not cut by a void, so it would close the skylight).
  const lawn = (levelId: Id, x: number, z: number) => {
    const id = nextId('room')
    doc.rooms[id] = { id, levelId, at: P(x, z), floor: DEFAULT_FINISH.floor('lawn'), ceiling: DEFAULT_FINISH.wall() }
  }
  lawn(g, 1.6, 2.1) // S.monadelpha garden
  lawn(one, 20.5, 5.5) // Iroha Momiji garden court
  lawn(one, 1.6, 6.3) // Ivy garden
  lawn(two, 4.45, 6.55) // Olive court

  // The stairs: two U stairs of 20 risers each (3.5 m), 0.9 m wide, one on top of the other: the ground one climbs to
  // level 1, where the level-1 one stands, so each hole is filled by the stair above. Both climb west and turn left, so
  // their feet and tops face east, with room in front of each (at least 0.6 m clear). The ground store stands under
  // their flights as low walls (the landing leaves 1.5 m of headroom, the second flight about 1.9 m), so no flight is
  // cut by a wall. Both have railings: the ground stair's hole on level 1 is the foot of the level-1 stair, and V25 leaves
  // that stretch out of the railing, so the rest of the edge is railed as drawn.
  for (const levelId of [g, one]) {
    const stair: Stair = { id: nextId('stair'), levelId, at: P(11.15, 0.6), dir: 2, width: 0.9, kind: 'u', turn: 'left', finish: DEFAULT_FINISH.stair(), railing: true }
    const problem = stairProblem(doc, stair)
    if (problem) throw new Error(`optical-glass stair: ${problem}`)
    doc = { ...doc, stairs: { ...doc.stairs, [stair.id]: stair } }
  }

  // The roof over level 2's house, the Olive court left open; the court has none.
  // Its slab is the thinnest a roof may have (0.1 m), so its top is 11.0 m, the published top, 0.1 m over the screen's.
  // No parapet: the lowest railing (0.3 m) would stand to 11.3 m, past the screen's top by more than 0.1 m.
  const top = roof(doc, two, [P(3.15, 0), P(16.2, 0), P(16.2, 8.9), P(5.75, 8.9), P(5.75, 4.2), P(3.15, 4.2)], 'flat', 0)
  doc.roofs[top].slabThickness = ROOF_SLAB_MIN

  // Trees: Iroha Momiji in the court, an olive in the Olive court, one in the S.monadelpha garden.
  furniture(doc, one, 'tree', P(20.5, 5.8), 0)
  furniture(doc, one, 'small-tree', P(21.8, 1.6), 0)
  furniture(doc, one, 'small-tree', P(17.6, 7.4), 0)
  furniture(doc, two, 'small-tree', P(4.45, 6.55), 0)
  furniture(doc, g, 'small-tree', P(1.6, 2.1), 0)

  // The names, in English as the plans label them.
  const names: [Id, number, number, string][] = [
    [g, 1.6, 2.1, 'S.monadelpha garden'],
    [g, 4.45, 2.1, 'Tatami room'],
    [g, 6.7, 2.1, 'Lift'],
    [g, 8.4, 2.1, 'Store'],
    [g, 13.5, 1.4, 'Hall'],
    [g, 18.4, 1.45, 'Entrance'],
    [g, 9.8, 3.5, 'Corridor'],
    [g, 4.5, 6.55, 'Hobby room'],
    [g, 10.2, 6.55, 'WC, washroom, bathroom'],
    [g, 12.55, 6.55, 'Bedroom'],
    [g, 15.05, 5.9, 'Shoe room, walk-in closet'],
    [g, 19.1, 5.9, 'Car room'],
    [one, 1.6, 1.8, 'S.monadelpha garden'],
    [one, 1.6, 6.3, 'Ivy garden'],
    [one, 4.45, 2.1, 'Store'],
    [one, 6.7, 2.1, 'Lift'],
    [one, 9, 6.3, 'Kitchen, dining and living'],
    [one, 20.5, 4.45, 'Iroha Momiji garden court'],
    [two, 4.45, 2.1, "Children's room 1"],
    [two, 6.7, 2.1, 'Lift'],
    [two, 10, 3.5, 'Stair and corridor'],
    [two, 14.6, 2.1, "Children's room 2"],
    [two, 4.45, 6.55, 'Olive court'],
    [two, 6.8, 6.55, 'Washroom and bathroom'],
    [two, 8.65, 6.55, 'Laundry, sauna'],
    [two, 10.6, 6.55, 'WC and closet'],
    [two, 13.95, 6.55, 'Main bedroom'],
    [two, 19.6, 4.45, 'Court'],
  ]
  for (const [levelId, x, z, name] of names) {
    const id = nextId('label')
    doc.roomLabels[id] = { id, levelId, at: P(x, z), name }
  }

  // The walls' ids came from insertWalls; give them the counter's, in the order they stand, so a rebuild is the same text.
  const ids = new Map(Object.keys(doc.walls).map((id) => [id, nextId('wall')]))
  doc.walls = Object.fromEntries(Object.values(doc.walls).map((wall) => [ids.get(wall.id)!, { ...wall, id: ids.get(wall.id)! }]))
  for (const o of Object.values(doc.openings)) o.wallId = ids.get(o.wallId)!
  return doc
}

/**
 * v44 (SPEC v44): free windows, each case once. A square room and a twelve-sided room wrapped in windows joined at
 * every corner; a window across two straight joints; one across the smooth joint of a curve; three windows one above
 * another beside a door with a window over it; a window from the ground floor up through the floor onto the wall
 * above; a door across a straight joint; and a window past a wall's free end, drawn red (its other wall gone).
 */
function v44House(): HouseDoc {
  let doc = emptyDoc()
  const g = doc.levels[0].id
  doc.levels.push({ id: 'l1', height: WALL_HEIGHT })
  const at = (x: number, z: number): Vec2 => ({ x: x - 10 + 0, z: z - 10 + 0 })
  /** One opening by its wall's two ends, at metres `offset` from the wall's a end (or from `from`, its other end). */
  const place = (levelId: Id, a: Vec2, b: Vec2, offset: number, patch: Partial<HouseDoc['openings'][Id]>, preset: OpeningPreset = 'windowSmall') => {
    const id = wallBetween(doc, levelId, a, b)
    const wall = doc.walls[id]
    opening(doc, id, preset, (samePoint(wall.a, a) ? offset : arcLength(wall) - offset) / arcLength(wall), patch)
  }
  const band = { sill: 0.9, height: 1.4 }
  // A square room wrapped in windows, each from corner to corner.
  const square = [at(0, 0), at(4, 0), at(4, 4), at(0, 4)]
  doc = walls(doc, loop(square), g)
  for (const [i, p] of square.entries()) place(g, p, square[(i + 1) % 4], 2, { ...band, width: 4 })
  // A twelve-sided room, the same.
  const twelve = Array.from({ length: 12 }, (_, i) => {
    const angle = (i * Math.PI) / 6
    return at(11 + 2.5 * Math.cos(angle), 2 + 2.5 * Math.sin(angle))
  })
  doc = walls(doc, loop(twelve), g)
  const side = Math.hypot(twelve[1].x - twelve[0].x, twelve[1].z - twelve[0].z)
  for (const [i, p] of twelve.entries()) place(g, p, twelve[(i + 1) % 12], side / 2, { ...band, width: side })
  // A wall in three parts on one line, a 5 m window across both joints.
  doc = walls(doc, [[at(0, 9), at(3, 9)], [at(3, 9), at(6, 9)], [at(6, 9), at(9, 9)]], g)
  place(g, at(3, 9), at(6, 9), 1.5, { ...band, width: 5 })
  // A half circle in two quarters, a 2 m window across the smooth joint at its top.
  const [c0, c1, c2] = [at(12, 10), at(14, 8), at(16, 10)]
  const quarter = (a: Vec2, b: Vec2): number => {
    const sag = 2 - Math.SQRT2
    return [sag, -sag].find((bulge) => {
      const mid = pointAt({ a, b, bulge }, arcLength({ a, b, bulge }) / 2)
      return Math.abs(Math.hypot(mid.x - (14 - 10), mid.z - (10 - 10)) - 2) < 1e-6
    })!
  }
  doc = walls(doc, [[c0, c1, quarter(c0, c1)], [c1, c2, quarter(c1, c2)]], g)
  place(g, c0, c1, arcLength(doc.walls[wallBetween(doc, g, c0, c1)]), { ...band, width: 2 })
  // Three windows one above another, and a door with a window over it.
  const [e0, e1] = [at(0, 15), at(5, 15)]
  doc = walls(doc, [[e0, e1]], g)
  place(g, e0, e1, 1.5, { width: 1, sill: 0.2, height: 0.6 })
  place(g, e0, e1, 1.5, { width: 1, sill: 1.0, height: 0.8 })
  place(g, e0, e1, 1.5, { width: 1, sill: 2.0, height: 0.7 })
  place(g, e0, e1, 3.6, {}, 'door')
  place(g, e0, e1, 3.6, { width: 0.9, sill: 2.3, height: 0.5 })
  // A room on two floors, a window from 1 m up on the ground floor through the floor to 1.2 m up the wall above.
  const tower = [at(8, 14), at(12, 14), at(12, 18), at(8, 18)]
  doc = walls(doc, loop(tower), g)
  doc = walls(doc, loop(tower), 'l1')
  place(g, tower[0], tower[1], 2, { width: 2, sill: 1, height: WALL_HEIGHT - 1 + 0.2 + 1.2 })
  // A door across a straight joint.
  doc = walls(doc, [[at(0, 21), at(3, 21)], [at(3, 21), at(6, 21)]], g)
  place(g, at(0, 21), at(3, 21), 3, {}, 'door')
  // A window that ran on onto a wall since deleted: past its wall's free end, red.
  doc = walls(doc, [[at(14, 21), at(17, 21)]], g)
  place(g, at(14, 21), at(17, 21), 2.6, { ...band, width: 1.2 })

  const ids = new Map(Object.keys(doc.walls).map((id) => [id, nextId('wall')]))
  doc.walls = Object.fromEntries(Object.values(doc.walls).map((wall) => [ids.get(wall.id)!, { ...wall, id: ids.get(wall.id)! }]))
  for (const o of Object.values(doc.openings)) o.wallId = ids.get(o.wallId)!
  return doc
}

export function referenceHouses(): Record<string, HouseDoc> {
  counter = 0
  // New houses go last, so the ids of the older ones stay as they were.
  return { 'glass-box': glassBox(), cottage: cottage(), 'split-level': splitLevel(), turned: turned(), 'split-house': splitHouse(), v15: v15House(), v16: v16House(), v17: v17House(), v18: v18House(), v19: v19House(), v21: v21House(), 'v21-lights': v21LightsHouse(), 'v23-street': v23StreetHouse(), 'optical-glass': opticalGlassHouse(), v44: v44House() }
}


