// v42 phase 1 (SPEC v42 rules F2-F6): parts meet the walls under them and each other.
import { describe, expect, it } from 'vitest'
import { WALL_THICKNESS } from '../../core/constants'
import type { FloorShape, HouseDoc, RoofShape, Vec2 } from '../../core/types'
import { roofCuts } from '../roofs/roofCuts'
import { roofGeometry } from '../roofs/roofGeometry'
import { flatRoofOutline } from '../roofs/surface'
import { wallBands } from '../walls/joins'
import { docWith, type Ends } from '../walls/testDocs'
import { floorCuts, isPatch, levelSlabOutlines, roomSlabCuts } from './fit'
import { drawnOutline, flushOutline } from './flush'
import { grownAlong, restingWalls } from './slab'

/** a wall's far face: the slab reaches it exactly (v43 J3; v42 stood it 2 mm past) */
const REACH = WALL_THICKNESS / 2
const plaster = { kind: 'plaster', color: 'chalk' } as const

/** A 4 × 4 room from (x, z) to (x + 4, z + 4), as four walls named by `prefix`. */
const square = (prefix: string, x = 0, z = 0): Record<string, Ends> => ({
  [`${prefix}s`]: [x, z, x + 4, z],
  [`${prefix}e`]: [x + 4, z, x + 4, z + 4],
  [`${prefix}n`]: [x + 4, z + 4, x, z + 4],
  [`${prefix}w`]: [x, z + 4, x, z],
})

const rect = (x1: number, z1: number, x2: number, z2: number): Vec2[] => [
  { x: x1, z: z1 },
  { x: x2, z: z1 },
  { x: x2, z: z2 },
  { x: x1, z: z2 },
]

/** True when p lies inside the polygon or within a tenth of a millimetre of its edge. */
function insideOrOn(polygon: readonly Vec2[], p: Vec2): boolean {
  let inside = false
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [a, b] = [polygon[i], polygon[j]]
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * (b.x - a.x) + (p.z - a.z) * (b.z - a.z)) / ((b.x - a.x) ** 2 + (b.z - a.z) ** 2)))
    if (Math.hypot(p.x - a.x - t * (b.x - a.x), p.z - a.z - t * (b.z - a.z)) < 1e-4) return true
    if (a.z > p.z !== b.z > p.z && p.x < ((b.x - a.x) * (p.z - a.z)) / (b.z - a.z) + a.x) inside = !inside
  }
  return inside
}

/** The ground's walls, and a first floor ('l1', 3.2 up) with these walls. */
function storeys(ground: Record<string, Ends>, upper: Record<string, Ends> = {}): HouseDoc {
  const doc = docWith({ ...ground, ...upper })
  doc.levels.push({ id: 'l1', height: 3 })
  for (const id of Object.keys(upper)) doc.walls[id].levelId = 'l1'
  return doc
}

const floor = (id: string, levelId: string, nodes: Vec2[], height = 0): FloorShape => ({
  id,
  levelId,
  nodes,
  finish: { kind: 'oak', color: '#b98a5e' },
  height,
  sideFinish: plaster,
})

const flatRoof = (id: string, nodes: Vec2[], extra: Partial<RoofShape> = {}): RoofShape => ({
  id,
  levelId: 'ground',
  nodes,
  bulges: nodes.map(() => 0),
  style: 'flat',
  pitchDeg: 30,
  pitchDegB: 30,
  ridgeAlongFirstEdge: true,
  overhangs: nodes.map(() => 0),
  baseOffset: 0,
  slabThickness: 0.2,
  slopes: { kind: 'membrane', color: 'slate' } as RoofShape['slopes'],
  ends: plaster,
  ...extra,
})

/** The smallest and largest x and z of an outline. */
function bounds(outline: readonly Vec2[]) {
  const xs = outline.map((p) => p.x)
  const zs = outline.map((p) => p.z)
  return { x: [Math.min(...xs), Math.max(...xs)], z: [Math.min(...zs), Math.max(...zs)] }
}

const near = (values: number[]) => values.map((v) => expect.closeTo(v, 6))

describe('an upstairs floor over the walls below (rule F2)', () => {
  it('reaches every outer face of a 4 × 4 room on 4 of 4 edges', () => {
    const doc = storeys(square('g'))
    const outline = drawnOutline(doc, floor('f', 'l1', rect(0, 0, 4, 4)))
    expect(bounds(outline)).toEqual({ x: near([-REACH, 4 + REACH]), z: near([-REACH, 4 + REACH]) })
  })

  it('reaches the face of a thicker wall below by its own half', () => {
    const doc = storeys(square('g'))
    doc.walls.gs.thickness = 0.3
    const outline = drawnOutline(doc, floor('f', 'l1', rect(0, 0, 4, 4)))
    expect(bounds(outline).z[0]).toBeCloseTo(-0.15, 6)
  })

  it('grows only the edges that run along a wall below: a balcony past the house keeps its outer edges', () => {
    // A balcony from the north wall out to z = 6: only its south edge lies on a wall.
    const doc = storeys(square('g'))
    const outline = drawnOutline(doc, floor('f', 'l1', rect(0, 4, 4, 6)))
    expect(bounds(outline)).toEqual({ x: near([0, 4]), z: near([4 - REACH, 6]) })
  })

  it('leaves a raised platform, a ground floor and a floor over lower walls as drawn', () => {
    const doc = storeys(square('g'))
    expect(bounds(drawnOutline(doc, floor('p', 'l1', rect(0, 0, 4, 4), 0.3)))).toEqual({ x: near([0, 4]), z: near([0, 4]) })
    expect(bounds(drawnOutline(doc, floor('g', 'ground', rect(0, 0, 4, 4))))).toEqual({ x: near([0, 4]), z: near([0, 4]) })
    const low = storeys(square('g'))
    for (const wall of Object.values(low.walls)) wall.low = 1.1
    expect(bounds(drawnOutline(low, floor('f', 'l1', rect(0, 0, 4, 4))))).toEqual({ x: near([0, 4]), z: near([0, 4]) })
  })
})

describe('a part with a corner at a free wall end (rules F2, F6)', () => {
  it('reaches the end’s face: a balcony over a lone wall covers it from end to end', () => {
    const doc = storeys({ lone: [0, 0, 4, 0] })
    const outline = drawnOutline(doc, floor('f', 'l1', rect(0, 0, 4, 2)))
    expect(bounds(outline)).toEqual({ x: near([-REACH, 4 + REACH]), z: near([-REACH, 2]) })
  })

  it('reaches both free ends of an L, and leaves its corner as a corner', () => {
    const doc = storeys({ a: [0, 0, 4, 0], b: [4, 0, 4, 3] })
    const outline = drawnOutline(doc, floor('f', 'l1', rect(0, 0, 4, 3)))
    expect(bounds(outline)).toEqual({ x: near([-REACH, 4 + REACH]), z: near([-REACH, 3 + REACH]) })
  })

  it('reaches it too when the corner was first carried to a face beside it (a wall along the next edge)', () => {
    // The floor's corner at (4, 0) moves to the lone wall's far face as its south edge grows; the end is still its.
    const doc = storeys({ lone: [0, 0, 4, 0] })
    const outline = drawnOutline(doc, floor('f', 'l1', [{ x: 0, z: -REACH }, { x: 4, z: -REACH }, { x: 4, z: 2 }, { x: 0, z: 2 }]))
    expect(bounds(outline).x).toEqual(near([-REACH, 4 + REACH]))
  })

  it('reaches the face of a wall ending part way along an edge, under the part', () => {
    // A fin under a balcony from its north edge to its south edge: both ends would poke out half a wall.
    const doc = storeys({ fin: [2, 0, 2, -2] })
    const outline = drawnOutline(doc, floor('f', 'l1', rect(0, -2, 4, 0)))
    expect(bounds(outline).z).toEqual(near([-2 - REACH, REACH]))
    expect(bounds(outline).x).toEqual(near([0, 4]))
  })

  it('leaves an edge as drawn where a wall ending on it runs away at a slant (reviewer, 20° and 44°)', () => {
    for (const degrees of [11, 20, 44]) {
      const r = (degrees * Math.PI) / 180
      const doc = storeys({ away: [2, 0, 2 + 3 * Math.cos(r), -3 * Math.sin(r)] })
      expect(bounds(drawnOutline(doc, floor('f', 'l1', rect(0, 0, 4, 2)))).z[0]).toBeCloseTo(0, 9)
    }
  })

  it('covers the end of a wall running in under the part 3°-10° off its edge (reviewer)', () => {
    // A wall 9.9° off the triangle's long edge, ending on it at (0, 0) and running in under the floor.
    const doc = storeys({ slant: [0, 0, 1, 0.3] })
    const tri = [{ x: 0, z: 0 }, { x: 4, z: 0 }, { x: 4, z: 2 }]
    const outline = drawnOutline(doc, floor('f', 'l1', tri))
    // The end face's far corner: half a wall back from (0, 0) along the wall, half a wall to its side.
    const u = { x: 1 / Math.hypot(1, 0.3), z: 0.3 / Math.hypot(1, 0.3) }
    const h = WALL_THICKNESS / 2
    for (const side of [1, -1]) {
      const corner = { x: -u.x * h + u.z * h * side, z: -u.z * h - u.x * h * side }
      expect(insideOrOn(outline, corner)).toBe(true)
    }
  })

  it('leaves an edge as drawn where a wall ending on it part way runs away from the part', () => {
    const doc = storeys({ fin: [2, 0, 2, 3] })
    const outline = drawnOutline(doc, floor('f', 'l1', rect(0, -2, 4, 0)))
    expect(bounds(outline).z[1]).toBeCloseTo(0, 6)
  })

  it('leaves a corner that only touches a wall running away from the part as drawn', () => {
    // The wall starts at the floor's corner and runs away from it: its end face looks into the floor.
    const doc = storeys({ away: [4, 0, 8, 0] })
    const outline = drawnOutline(doc, floor('f', 'l1', rect(0, -2, 4, 0)))
    expect(bounds(outline).x[1]).toBeCloseTo(4, 6)
  })

  it('reaches no end that meets a tall wall rising past it (met at its top, as the walls are drawn)', () => {
    const doc = storeys({ a: [0, 0, 4, 0], tall: [4, 0, 4, 3] })
    doc.walls.tall.heightTo = 'l1'
    const f = floor('f', 'l1', rect(0, 0, 4, 3))
    // As without F2b: the wall along z = 0 rests under the floor; its end at (4, 0) meets the tall wall.
    const before = grownAlong(flushOutline(doc, 'l1', f.nodes), restingWalls(doc, 'l1'))
    expect(bounds(drawnOutline(doc, f)).x[1]).toBeCloseTo(bounds(before).x[1], 9)
  })

  it('moves an edge a wall runs along for part of its length out whole, with no step at the wall’s free end (v43 W1)', () => {
    const doc = storeys({ half: [0, 0, 2, 0] })
    const outline = drawnOutline(doc, floor('f', 'l1', rect(0, 0, 4, 2)))
    const out = outline.filter((p) => Math.abs(p.z + REACH) < 1e-6)
    expect(Math.min(...out.map((p) => p.x))).toBeCloseTo(-REACH, 6)
    expect(Math.max(...out.map((p) => p.x))).toBeCloseTo(4, 6)
    expect(bounds(outline).x[1]).toBeCloseTo(4, 6)
  })

  it('reaches the ends’ faces on a curved floor’s straight edges, never on its curve’s chords', () => {
    const doc = storeys({ lone: [0, 0, 4, 0] })
    // The north edge bows out; the straight edges at x = 0 and x = 4 pass through the wall's free ends.
    const curved = { ...floor('f', 'l1', rect(0, 0, 4, 2)), bulges: [0, 0, 0.5, 0] }
    const outline = drawnOutline(doc, curved)
    expect(bounds(outline).x).toEqual(near([-REACH, 4 + REACH]))
    expect(bounds(outline).z[0]).toBeCloseTo(-REACH, 6)
    // The node where the curve starts on a free end (a wall running in under the floor): the straight edge reaches the
    // end's face, the curve's chord from it takes nothing (no one-chord tab), so the curve itself is as drawn.
    const bowed = { ...floor('g', 'l1', rect(0, 0, 4, 2)), bulges: [0, 0, 0.5, 0] }
    const curve = (doc: HouseDoc) => drawnOutline(doc, bowed).filter((p) => p.z > 2.01)
    expect(curve(storeys({ diagonal: [4, 2, 2, 1] }))).toEqual(curve(storeys({})))
    expect(bounds(drawnOutline(storeys({ diagonal: [4, 2, 2, 1] }), bowed)).x[1]).toBeGreaterThan(4.01)
  })

  it('pushes a flat roof’s edge out to the end’s face where only a low wall meets it there', () => {
    const doc = docWith({ lone: [0, 0, 4, 0], low: [4, 0, 4, 2] })
    doc.walls.low.low = 1
    const roof = flatRoof('r', rect(0, -2, 4, 0))
    doc.roofs.r = roof
    const xs = flatRoofOutline(doc, roof).map((p) => p.x)
    expect(Math.max(...xs)).toBeCloseTo(4 + WALL_THICKNESS / 2, 6)
  })

  it('pushes a flat roof’s edge out to the end’s face, its overhang counted from there', () => {
    const doc = docWith({ lone: [0, 0, 4, 0] })
    const roof = flatRoof('r', rect(0, -2, 4, 0), { overhangs: [0, 0, 0, 0] })
    doc.roofs.r = roof
    const xs = flatRoofOutline(doc, roof).map((p) => p.x)
    expect(Math.min(...xs)).toBeCloseTo(-WALL_THICKNESS / 2, 6)
    expect(Math.max(...xs)).toBeCloseTo(4 + WALL_THICKNESS / 2, 6)
  })
})

describe('an upstairs terrace beside the level’s rooms (rule F3)', () => {
  // A room upstairs over the ground room, and a terrace over the ground east of it.
  const house = () => storeys({ ...square('g'), ...square('h', 4) }, square('u'))

  it('loses what lies over the level’s slabs', () => {
    const doc = house()
    const terrace = floor('t', 'l1', rect(4, 0, 8, 4))
    expect(isPatch(doc, terrace)).toBe(false)
    expect(floorCuts(doc, terrace)).toEqual(levelSlabOutlines(doc, 'l1'))
    expect(levelSlabOutlines(doc, 'l1')).toHaveLength(1)
  })

  it('cuts nothing from a patch on a room, nor anything on the ground', () => {
    const doc = house()
    const patch = floor('p', 'l1', rect(1, 1, 2, 2))
    expect(isPatch(doc, patch)).toBe(true)
    expect(floorCuts(doc, patch)).toEqual([])
    expect(levelSlabOutlines(doc, 'ground')).toEqual([])
  })
})

describe('two floors at one height (rule F4)', () => {
  it('draws the later where they overlap: the earlier loses it, the later nothing', () => {
    const doc = docWith({})
    doc.floors.a = floor('a', 'ground', rect(0, 0, 3, 3), 0.05)
    doc.floors.b = floor('b', 'ground', rect(2, 0, 5, 3), 0.05)
    expect(floorCuts(doc, doc.floors.a)).toEqual([drawnOutline(doc, doc.floors.b)])
    expect(floorCuts(doc, doc.floors.b)).toEqual([])
  })

  it('cuts nothing between floors at different heights or on different levels', () => {
    const doc = storeys({})
    doc.floors.a = floor('a', 'ground', rect(0, 0, 3, 3), 0.05)
    doc.floors.b = floor('b', 'ground', rect(2, 0, 5, 3), 0.3)
    doc.floors.c = floor('c', 'l1', rect(0, 0, 3, 3), 0.05)
    expect(floorCuts(doc, doc.floors.a)).toEqual([])
  })
})

describe('room slabs meeting (rule F3)', () => {
  const a = { polygon: rect(-3, -2, 0, 2), slab: rect(-3.077, -2.077, 0.077, 2.077) }
  const b = { polygon: rect(0, -2, 3, 2), slab: rect(-0.077, -2.077, 3.077, 2.077) }

  it('cuts each with its neighbour’s room, and the later with the earlier’s slab past it', () => {
    expect(roomSlabCuts([a, b], 0)).toEqual([b.polygon])
    const [room, ...corners] = roomSlabCuts([a, b], 1)
    expect(room).toEqual(a.polygon)
    // What is left of a's slab off b's room: its own side, and the two corner squares over the outer walls.
    const xs = corners.flatMap((ring) => ring.map((p) => p.x))
    expect(Math.min(...xs)).toBeCloseTo(-3.077, 6)
    expect(Math.max(...xs)).toBeCloseTo(0.077, 6)
  })

  it('cuts a nested room’s whole slab out of the outer one, and nothing out of the nested one', () => {
    const outer = { polygon: rect(-4, -4, 4, 4), slab: rect(-4.077, -4.077, 4.077, 4.077) }
    const inner = { polygon: rect(-1, -1, 1, 1), slab: rect(-1.077, -1.077, 1.077, 1.077) }
    expect(roomSlabCuts([outer, inner], 0)).toEqual([inner.slab])
    expect(roomSlabCuts([outer, inner], 1)).toEqual([])
  })
})

describe('a flat roof under the level above (rule F5)', () => {
  it('is cut cleanly where its edge, flush with the wall face (v43 J3), runs on the slab’s own edge', () => {
    // Every edge held by a wall (its face 0.075 out), the slab of a room over the west half reaching the same faces:
    // the roof's west, north and south edges and the slab's lie on the same lines.
    const roof = flatRoof('r', rect(0, 0, 8, 4))
    const slab = rect(-0.075, -0.075, 4.075, 4.075)
    const geometry = roofGeometry(roof, 3, true, [0.075, 0.075, 0.075, 0.075], [], [], undefined, undefined, [slab])
    geometry.computeBoundingBox()
    const { min, max } = geometry.boundingBox!
    expect([min.x, max.x, min.z, max.z]).toEqual([expect.closeTo(4.075, 6), expect.closeTo(8.075, 6), expect.closeTo(-0.075, 6), expect.closeTo(4.075, 6)])
    // No sliver left along the shared lines: the top is the east half and no more.
    const position = geometry.getAttribute('position')
    const index = geometry.getIndex()
    const corner = (i: number) => {
      const k = index ? index.getX(i) : i
      return [position.getX(k), position.getY(k), position.getZ(k)]
    }
    let up = 0
    for (let i = 0; i < (index ?? position).count; i += 3) {
      const [a, b, c] = [corner(i), corner(i + 1), corner(i + 2)]
      if (Math.min(a[1], b[1], c[1]) > max.y - 1e-6) up += Math.abs((b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2])) / 2
    }
    expect(up).toBeCloseTo(4 * 4.15, 5)
  })

  it('is cut where the level above has its slab and its floors', () => {
    const doc = storeys({ ...square('g'), ...square('h', 4) }, square('u'))
    doc.floors.t = floor('t', 'l1', rect(4, 0, 8, 4))
    const roof = flatRoof('r', rect(0, 0, 8, 4))
    doc.roofs.r = roof
    expect(roofCuts(doc, roof)).toEqual([...levelSlabOutlines(doc, 'l1'), drawnOutline(doc, doc.floors.t)])
  })

  it('cuts nothing out of a roof well above the slab, a pitched roof or a roof on the top level', () => {
    const doc = storeys(square('g'), square('u'))
    expect(roofCuts(doc, flatRoof('r', rect(0, 0, 4, 4), { baseOffset: 0.5 }))).toEqual([])
    // v43 (J3): a terrace lowered through the slab's thickness shares it too, so it is cut; one wholly under it is not.
    expect(roofCuts(doc, flatRoof('r', rect(0, 0, 4, 4), { baseOffset: -0.1 }))).toEqual(levelSlabOutlines(doc, 'l1'))
    expect(roofCuts(doc, flatRoof('r', rect(0, 0, 4, 4), { baseOffset: -0.2 }))).toEqual([])
    expect(roofCuts(doc, flatRoof('r', rect(0, 0, 4, 4), { style: 'gable' }))).toEqual([])
    expect(roofCuts(doc, flatRoof('r', rect(0, 0, 4, 4), { levelId: 'l1' }))).toEqual([])
  })

  it('of two flat roofs of a level on one base, cuts the earlier where the later is', () => {
    const doc = docWith(square('g'))
    doc.roofs.a = flatRoof('a', rect(0, 0, 4, 4))
    doc.roofs.b = flatRoof('b', rect(2, 0, 6, 4))
    expect(roofCuts(doc, doc.roofs.a)).toHaveLength(1)
    expect(roofCuts(doc, doc.roofs.b)).toEqual([])
    // A changed house is a new doc, as every commit makes (what was worked out is kept per doc).
    const raised = structuredClone(doc)
    raised.roofs.b.baseOffset = 0.3
    expect(roofCuts(raised, raised.roofs.a)).toEqual([])
  })
})

describe('a free wall end (rule F6)', () => {
  it('reaches half the wall past its point, so a wall on the grid covers both grid points', () => {
    const [band] = wallBands(docWith({ w: [0, 0, 4, 0] }), 'ground').get('w')!
    expect(band.ends).toEqual([WALL_THICKNESS / 2, WALL_THICKNESS / 2])
    const thick = docWith({ w: [0, 0, 4, 0] })
    thick.walls.w.thickness = 0.3
    expect(wallBands(thick, 'ground').get('w')![0].ends).toEqual([0.15, 0.15])
  })

  it('keeps a joined end as it was: a corner is mitred, the other end free', () => {
    const [band] = wallBands(docWith({ w: [0, 0, 4, 0], v: [4, 0, 4, 4] }), 'ground').get('w')!
    expect(band.ends[0]).toBe(WALL_THICKNESS / 2)
    expect(band.ends[1]).not.toBe(WALL_THICKNESS / 2)
  })

  it('keeps two walls carrying straight on from each other ending at their shared point', () => {
    const bands = wallBands(docWith({ w: [0, 0, 2, 0], v: [2, 0, 4, 0] }), 'ground')
    expect(bands.get('w')![0].ends).toEqual([WALL_THICKNESS / 2, 0])
    expect(bands.get('v')![0].ends).toEqual([0, WALL_THICKNESS / 2])
  })
})
