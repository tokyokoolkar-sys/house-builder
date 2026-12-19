// v42 (SPEC v42 rules R2-R4): a solid railing's body takes the wall under it, the edge it stands by, mitred corners
// and ends on the face of a wall it meets.
import { describe, expect, it } from 'vitest'
import { PARAPET_THICKNESS } from '../../core/constants'
import type { FloorShape, HouseDoc, Railing, Vec2 } from '../../core/types'
import { docWith } from '../walls/testDocs'
import { solidOutlines, solidRuns } from './railingBody'
import { railingWalls } from './railingGeometry'

type Ends = [number, number, number, number]

/** The ground's walls (up to 3), and a first floor l1 with its own walls. */
function storeys(ground: Record<string, Ends>, upper: Record<string, Ends> = {}): HouseDoc {
  const doc = docWith({ ...ground, ...upper })
  doc.levels.push({ id: 'l1', height: 3 })
  for (const id of Object.keys(upper)) doc.walls[id].levelId = 'l1'
  return doc
}

const at = (x: number, z: number): Vec2 => ({ x, z })
const solid = (nodes: Vec2[], levelId = 'l1'): Railing => ({ id: 'r', levelId, nodes, kind: 'solid', height: 1, finish: { kind: 'steel', color: 'graphite' } }) as unknown as Railing
const floor = (id: string, nodes: Vec2[]): FloorShape =>
  ({ id, levelId: 'l1', nodes, finish: { kind: 'oak', color: '#b98a5e' }, height: 0, sideFinish: { kind: 'plaster', color: 'chalk' } }) as FloorShape
const close = (v: number) => expect.closeTo(v, 9)
const half = PARAPET_THICKNESS / 2

describe('solid railing body (v42 R2)', () => {
  it('over a wall of the level below takes that wall’s faces', () => {
    const doc = storeys({ s: [0, 0, 4, 0] })
    // Walls are 15 cm, centred: the body runs from 7.5 cm left of the line to 7.5 cm right.
    expect(solidRuns(doc, solid([at(0, 0), at(4, 0)]))).toEqual([{ left: close(0.075), right: close(0.075) }])
    // Run the other way along it: the same faces.
    expect(solidRuns(doc, solid([at(4, 0), at(0, 0)]))).toEqual([{ left: close(0.075), right: close(0.075) }])
  })

  it('with its points 5 cm off the wall’s line still takes the wall’s faces', () => {
    const doc = storeys({ s: [0, 0, 4, 0] })
    // Points at z = 0.05; the run's left (its left normal for +x is -z) reaches back to the face at z = -0.075.
    expect(solidRuns(doc, solid([at(0, 0.05), at(4, 0.05)]))).toEqual([{ left: close(0.125), right: close(0.025) }])
  })

  it('over a thick or offset wall takes its thickness and line', () => {
    const doc = storeys({ s: [0, 0, 4, 0] })
    doc.walls.s.thickness = 0.3
    expect(solidRuns(doc, solid([at(0, 0), at(4, 0)]))).toEqual([{ left: close(0.15), right: close(0.15) }])
  })

  it('by the drawn edge of a floor with no wall below: its outer face on that edge, PARAPET_THICKNESS deep inside', () => {
    const doc = storeys({})
    doc.floors.f = floor('f', [at(0, 0), at(4, 0), at(4, 3), at(0, 3)])
    // With no wall below, the floor is drawn on its points (flush.ts grows it only over walls): along x = 4 the outside is +x.
    const [run] = solidRuns(doc, solid([at(4, 0), at(4, 3)]))
    // Running +z, the left normal is (1, 0): the outside.
    expect(run).toEqual({ left: close(0), right: close(PARAPET_THICKNESS) })
  })

  it('by a floor edge that a free wall end below pushes out, follows the edge as drawn (a terrace)', () => {
    // A wall below ending free at (4, 1), part way along the floor's edge x = 4: the whole edge reaches its end face.
    const doc = storeys({ fin: [2, 1, 4, 1] })
    doc.floors.f = floor('f', [at(0, 0), at(4, 0), at(4, 3), at(0, 3)])
    const [run] = solidRuns(doc, solid([at(4, 0), at(4, 3)]))
    expect(run.left).toBeCloseTo(0.075 + 0.002, 9)
    expect(run.left + run.right).toBeCloseTo(PARAPET_THICKNESS, 9)
  })

  it('takes the wall’s faces on a short run tilted off it, measured across from the run, not from the wall’s far end (v43)', () => {
    // A 5 cm run 1.5° off a 5 m wall's line, starting on it 3 m from the wall's start: a curve's first chord.
    const doc = storeys({ s: [-5, 0, -10, 0] })
    const r = (1.5 * Math.PI) / 180
    const [run] = solidRuns(doc, solid([at(-8, 0), at(-8 + 0.05 * Math.cos(r), 0.05 * Math.sin(r))]))
    // The wall's line lies under the run's middle (0.65 mm off it): each side 7.5 cm from it, to within a millimetre.
    expect(run.left).toBeCloseTo(0.075, 2)
    expect(run.right).toBeCloseTo(0.075, 2)
    expect(run.left + run.right).toBeCloseTo(0.15, 3)
  })

  it('standing free stays centred, PARAPET_THICKNESS thick', () => {
    expect(solidRuns(storeys({}), solid([at(0, 0), at(4, 0)]))).toEqual([{ left: close(half), right: close(half) }])
  })
})

describe('solid railing outlines (v42 R3, R4, R5)', () => {
  it('mitres a corner: each side ends where its two lines cross', () => {
    const doc = storeys({ s: [0, 0, 4, 0], e: [4, 0, 4, 3] })
    const [first, second] = solidOutlines(doc, solid([at(0, 0), at(4, 0), at(4, 3)]))
    // Quads: [a left, b left, b right, a right]. Turning right at (4, 0): the outer corner is (4.075, -0.075).
    expect(first[1]).toEqual({ x: close(4.075), z: close(-0.075) })
    expect(first[2]).toEqual({ x: close(3.925), z: close(0.075) })
    expect(second[0]).toEqual(first[1])
    expect(second[3]).toEqual(first[2])
  })

  it('ends square at a free end, and on the near face of a wall it meets on its own level', () => {
    // The house wall upstairs along x = 0; the railing runs from x = 2 to the wall's line.
    const doc = storeys({}, { h: [0, -1, 0, 3] })
    const [quad] = solidOutlines(doc, solid([at(2, 1), at(0, 1)]))
    expect(quad[0].x).toBeCloseTo(2, 9)
    expect(quad[3].x).toBeCloseTo(2, 9)
    // The end at the wall: on its face x = 0.075, not its line.
    expect(quad[1].x).toBeCloseTo(0.075, 9)
    expect(quad[2].x).toBeCloseTo(0.075, 9)
  })

  it('reaches a wall it stops short of, up to half the wall and 2 cm off its line', () => {
    const doc = storeys({}, { h: [0, -1, 0, 3] })
    const [quad] = solidOutlines(doc, solid([at(2, 1), at(0.09, 1)]))
    expect(quad[1].x).toBeCloseTo(0.075, 9)
  })

  it('ends square where a corner is sharper than the mitre can reach', () => {
    const doc = storeys({})
    // Doubling back at 178°: the mitre would land metres out.
    const [first, second] = solidOutlines(doc, solid([at(0, 0), at(4, 0), at(0, 0.1)]))
    expect(Math.hypot(first[1].x - 4, first[1].z)).toBeLessThan(0.2)
    expect(Math.hypot(second[0].x - 4, second[0].z)).toBeLessThan(0.2)
  })

  it('closes a railing whose last point is its first with a mitre there too', () => {
    const doc = storeys({})
    const loop = solidOutlines(doc, solid([at(0, 0), at(4, 0), at(4, 3), at(0, 3), at(0, 0)]))
    // Centred, 15 cm: the closing corner's outer point is (-0.075, -0.075), shared by the first and last outlines.
    expect(loop[0][0]).toEqual({ x: close(-0.075), z: close(-0.075) })
    expect(loop[3][1]).toEqual({ x: close(-0.075), z: close(-0.075) })
  })

  it('by two drawn edges in one line takes the outermost (a floor reaching past the slab)', () => {
    // A lone wall below ending free on the floor's edge pushes that floor's edge out; a second floor's edge stays.
    const doc = storeys({ fin: [2, 1, 4, 1] })
    doc.floors.f = floor('f', [at(0, 0), at(4, 0), at(4, 3), at(0, 3)])
    doc.floors.g = floor('g', [at(1, 0), at(4, 0), at(4, 3), at(1, 3)])
    doc.floors.g.height = 0
    const [run] = solidRuns(doc, solid([at(4, 0), at(4, 3)]))
    expect(run.left).toBeCloseTo(0.077, 9)
  })

  it('stands by what has its top at its foot: a platform’s edge, not a floor’s a metre below (review)', () => {
    const doc = storeys({})
    doc.floors.g = floor('g', [at(0, 0), at(4.2, 0), at(4.2, 3), at(0, 3)])
    doc.floors.f = { ...floor('f', [at(0, 0), at(4, 0), at(4, 3), at(0, 3)]), height: 1 }
    expect(solidRuns(doc, { ...solid([at(4, 0), at(4, 3)]), base: 1 })).toEqual([{ left: close(0), right: close(PARAPET_THICKNESS) }])
    // On the floor below, the floor's own edge, 20 cm further out.
    expect(solidRuns(doc, solid([at(4.2, 0), at(4.2, 3)]))).toEqual([{ left: close(0), right: close(PARAPET_THICKNESS) }])
  })

  it('is over an offset wall only where its points lie over the wall’s body (review)', () => {
    const doc = storeys({ s: [0, 0, 4, 0] })
    // 30 cm, pushed all to its left (-z for a wall running +x): nothing of it lies at z = +0.25.
    Object.assign(doc.walls.s, { thickness: 0.3, offset: 0.15 })
    expect(solidRuns(doc, solid([at(0, 0.25), at(4, 0.25)]))).toEqual([{ left: close(half), right: close(half) }])
    // Over its body, at z = -0.2, it takes its faces: z = -0.3 and the line.
    expect(solidRuns(doc, solid([at(0, -0.2), at(4, -0.2)]))).toEqual([{ left: close(0.1), right: close(0.2) }])
  })

  it('an end meeting a wall at a shallow angle reaches no further than a mitre, nor folds back (review)', () => {
    const doc = storeys({}, { h: [0, 0, 4, 0] })
    const run = (to: Vec2, length: number, deg: number) => {
      const r = (deg * Math.PI) / 180
      return solid([at(to.x - length * Math.cos(r), to.z + length * Math.sin(r)), to])
    }
    for (const [to, length, deg] of [[at(3.9, 0.09), 3, 4], [at(2, 0.09), 0.6, 5]] as const) {
      const [quad] = solidOutlines(doc, run(to, length, deg))
      const u = { x: Math.cos((deg * Math.PI) / 180), z: -Math.sin((deg * Math.PI) / 180) }
      // Each side runs forwards, and its end lies within 3 depths of the railing's own end.
      for (const [p, q] of [[quad[0], quad[1]], [quad[3], quad[2]]]) expect((q.x - p.x) * u.x + (q.z - p.z) * u.z).toBeGreaterThan(0)
      for (const p of [quad[1], quad[2]]) expect(Math.hypot(p.x - to.x, p.z - to.z)).toBeLessThanOrEqual(3 * PARAPET_THICKNESS + half + 1e-9)
    }
  })

  it('a run shorter than the mitres reach ends square rather than turning inside out (review)', () => {
    const doc = storeys({})
    // A U-turn with a 5 cm middle.
    const outlines = solidOutlines(doc, solid([at(0, 0), at(2, 0), at(2, 0.05), at(0, 0.05)]))
    outlines.forEach((quad, i) => {
      const [a, b] = [[at(0, 0), at(2, 0)], [at(2, 0), at(2, 0.05)], [at(2, 0.05), at(0, 0.05)]][i]
      const u = { x: Math.sign(b.x - a.x), z: Math.sign(b.z - a.z) }
      for (const [p, q] of [[quad[0], quad[1]], [quad[3], quad[2]]]) expect((q.x - p.x) * u.x + (q.z - p.z) * u.z).toBeGreaterThanOrEqual(-1e-9)
    })
  })

  it('a point twice in a row is one corner, mitred (review)', () => {
    const doc = storeys({})
    const outlines = solidOutlines(doc, solid([at(0, 0), at(4, 0), at(4, 0), at(4, 3)]))
    expect(outlines).toHaveLength(2)
    expect(outlines[0][1]).toEqual({ x: close(4.075), z: close(-0.075) })
  })

  it('the walker stops at the same outlines', () => {
    const doc = storeys({ s: [0, 0, 4, 0], e: [4, 0, 4, 3] })
    const railing = solid([at(0, 0), at(4, 0), at(4, 3)])
    expect(railingWalls(railing.nodes, 'solid', railing, doc)).toEqual(solidOutlines(doc, railing))
  })

  it('leaves the other kinds’ walker outlines as they were', () => {
    const doc = storeys({ s: [0, 0, 4, 0] })
    const bars: Railing = { ...solid([at(0, 0), at(4, 0)]), kind: 'bars' }
    expect(railingWalls(bars.nodes, 'bars', bars, doc)).toEqual(railingWalls(bars.nodes, 'bars', bars))
  })
})

describe('a solid railing’s end runs into the wall it meets (v43 R8)', () => {
  /** The largest reach past x = 1.075 (a wall's east face) of any corner. */
  const past = (outlines: Vec2[][], face: number) => Math.max(...outlines.flat().map((p) => p.x - face))

  it('stops at the far face where it meets a wall too slantwise to end on its near face', () => {
    // The wall upstairs along x = 1; the railing comes from the west 15° off it and ends inside it.
    const doc = storeys({}, { w: [1, -5, 1, -10] })
    const railing = solid([at(0.5, -9), at(1.05, -7)])
    expect(past(solidOutlines(doc, railing), 1.075)).toBeLessThanOrEqual(1e-9)
    // Still a body: its west side runs on, the corner past the face is on it.
    const [quad] = solidOutlines(doc, railing)
    expect(quad.some((p) => Math.abs(p.x - 1.075) < 1e-9)).toBe(true)
  })

  it('stops there across several runs, when the end comes in along a curve', () => {
    const doc = storeys({}, { w: [1, -5, 1, -10] })
    // Three runs bending in towards the wall's line, the last two inside its body.
    const railing = solid([at(0.4, -9.5), at(0.8, -8.3), at(1.0, -7.6), at(1.05, -7.0)])
    const outlines = solidOutlines(doc, railing)
    expect(past(outlines, 1.075)).toBeLessThanOrEqual(1e-9)
    // The runs stay joined: each run's end corners are the next one's start corners.
    for (let i = 0; i + 1 < outlines.length; i++) {
      expect(outlines[i + 1][0]).toEqual({ x: close(outlines[i][1].x), z: close(outlines[i][1].z) })
      expect(outlines[i + 1][3]).toEqual({ x: close(outlines[i][2].x), z: close(outlines[i][2].z) })
    }
  })

  it('stops at the far face when it comes in along the wall, from the side it comes from', () => {
    // The wall upstairs along z = -3; the railing comes down from the north and runs into it along its line.
    const doc = storeys({}, { w: [7, -3, 3, -3] })
    const outlines = solidOutlines(doc, solid([at(5.6, -1.8), at(5.15, -2.9), at(5, -3.03)]))
    expect(Math.min(...outlines.flat().map((p) => p.z))).toBeGreaterThanOrEqual(-3.075 - 1e-9)
  })

  it('leaves a railing running beside a wall, and one ending on its near face, as they were', () => {
    const doc = storeys({}, { w: [1, -5, 1, -10] })
    const beside = solid([at(0.8, -9), at(0.8, -6)])
    expect(solidOutlines(doc, beside)).toEqual(solidOutlines(storeys({}), beside))
    const square = solidOutlines(doc, solid([at(-1, -7), at(1, -7)]))
    expect(square[0][1].x).toBeCloseTo(0.925, 9)
    expect(square[0][2].x).toBeCloseTo(0.925, 9)
  })
})
