// v42 (SPEC v42 rules R2-R4): a solid railing's body takes the wall under it, the edge it stands by, mitred corners
// and ends on the face of a wall it meets.
import { describe, expect, it } from 'vitest'
import { PARAPET_THICKNESS } from '../../core/constants'
import { signedArea } from '../../core/geometry'
import type { FloorShape, HouseDoc, Railing, Vec2 } from '../../core/types'
import { polyline } from '../walls/arc'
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
    expect(run.left).toBeCloseTo(0.075, 9) // the end face exactly (v43 J3)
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
    expect(run.left).toBeCloseTo(0.075, 9)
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
    // Still a body: its west side runs on, the corner past the face a millimetre inside it (no end in the face's plane).
    const [quad] = solidOutlines(doc, railing)
    expect(quad.some((p) => Math.abs(p.x - 1.074) < 1e-9)).toBe(true)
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

describe('ends into a wall, wherever its walls are stored (v43 R8, review)', () => {
  /** Every corner's reach past x = -0.075 (B's outer face) and z = -0.075 (A's outer face). */
  const outside = (outlines: Vec2[][]) => Math.max(...outlines.flat().map((p) => Math.max(-0.075 - p.x, -0.075 - p.z)))

  it('stops at the outer faces of both walls of a corner it runs into, in either order', () => {
    const ends: Record<string, [number, number, number, number]> = { A: [0, 0, 5, 0], B: [0, 0, 0, 5] }
    for (const order of [['A', 'B'], ['B', 'A']]) {
      const doc = storeys({}, Object.fromEntries(order.map((k) => [k, ends[k]])))
      for (const nodes of [[at(0.3, 3), at(-0.03, 0.03)], [at(3, 0.3), at(0.03, -0.03)], [at(0.6, 4), at(-0.05, 0.04)]]) {
        expect(outside(solidOutlines(doc, solid(nodes)))).toBeLessThanOrEqual(1e-9)
      }
    }
  })

  it('a railing running out of a wall along its line: inside the wall beside it, flush with its face past its end', () => {
    const doc = storeys({}, { w: [1, -5, 1, -10] })
    const railing = solid([at(1.03, -6), at(1.03, -4.5), at(0, -4)])
    const [first, second] = solidOutlines(doc, railing)
    // Its far side on the wall's far face less a millimetre, beside the wall and on past its end; nothing past it.
    expect(Math.max(...first.map((p) => p.x))).toBeCloseTo(1.074, 9)
    // The run beyond it keeps its body, joined to the first.
    expect(second[0]).toEqual({ x: close(first[1].x), z: close(first[1].z) })
  })

  it('stops at the far face of a curved wall it runs into from outside, measured on the curve', () => {
    // Bulge 1.5 on a 5 m chord bows to -x: radius 2.833, centre (1.3333, -7.5); the outside is -x.
    const doc = storeys({}, { c: [0, -5, 0, -10] })
    doc.walls.c.bulge = 1.5
    const radius = (2.5 ** 2 + 1.5 ** 2) / 3
    const centre = at(radius - 1.5, -7.5)
    for (const degrees of [10, 20]) {
      const r = (degrees * Math.PI) / 180
      const end = at(-1.5 + 0.03, -7.5)
      const railing = solid([at(end.x - 0.5 * Math.sin(r), end.z + 0.5 * Math.cos(r)), end])
      const nearest = Math.min(...solidOutlines(doc, railing).flat().map((p) => Math.hypot(p.x - centre.x, p.z - centre.z)))
      expect(nearest).toBeGreaterThanOrEqual(radius - 0.075 - 0.001)
    }
  })
})

describe('a run inside a wall of its own level stays inside it (v43 R10)', () => {
  /** A ground wall rising through the first floor (6 m tall): a wall of the railing's own level. */
  const tall = () => {
    const doc = storeys({ t: [0, -3, 6, -3] })
    doc.walls.t.height = 6
    return doc
  }
  /** How far the body's corners reach out of the wall's faces z = -3.075 and -2.925 (negative: inside). */
  const out = (quad: Vec2[]) => Math.max(...quad.map((p) => Math.abs(p.z + 3) - 0.075))

  it('on the wall’s line: inside both faces, not on them', () => {
    const [quad] = solidOutlines(tall(), solid([at(1, -3), at(4, -3)]))
    expect(out(quad)).toBeLessThanOrEqual(-0.0005)
  })

  it('a centimetre off the line, and after a turn into it', () => {
    expect(out(solidOutlines(tall(), solid([at(1, -2.99), at(4, -2.99)]))[0])).toBeLessThanOrEqual(-0.0005)
    const [, second] = solidOutlines(tall(), solid([at(2, -1), at(2, -2.99), at(4, -2.99)]))
    expect(out(second.slice(1, 3))).toBeLessThanOrEqual(-0.0005)
  })

  it('by a floor edge on the wall’s far face: still inside', () => {
    // A floor whose edge lies 2 mm past the wall's south face: the railing by it would stand 2 mm proud of that face.
    const doc = tall()
    doc.floors.f = floor('f', [at(0, -3.077), at(6, -3.077), at(6, 2), at(0, 2)])
    const [quad] = solidOutlines(doc, solid([at(1, -3), at(4, -3)]))
    expect(out(quad)).toBeLessThanOrEqual(-0.0005)
  })

  it('along a curved wall, on its points: every run inside its faces', () => {
    // A tall curved ground wall (bulge 0.6 on a 4 m chord: about 4.4° between its pieces), the railing on its points.
    const doc = storeys({ c: [0, -3, 4, -3] })
    doc.walls.c.height = 6
    doc.walls.c.bulge = 0.6
    const points = polyline(doc.walls.c)
    const radius = (2 ** 2 + 0.6 ** 2) / 1.2
    // The centre: on the chord's perpendicular through (2, -3), a radius from the arc's middle point.
    const middle = points[Math.floor(points.length / 2)]
    const centre = at(2, middle.z + Math.sign(-3 - middle.z) * radius)
    // Off its line by a centimetre outward: a centred body would stand 1 cm out of the convex face.
    const nodes = points.map((p) => {
      const d = Math.hypot(p.x - centre.x, p.z - centre.z)
      return at(centre.x + ((p.x - centre.x) * (d + 0.01)) / d, centre.z + ((p.z - centre.z) * (d + 0.01)) / d)
    })
    expect(points.length).toBeGreaterThan(6)
    const reach = solidOutlines(doc, solid(nodes)).flatMap((q) => q.map((p) => Math.abs(Math.hypot(p.x - centre.x, p.z - centre.z) - radius)))
    expect(Math.max(...reach)).toBeLessThanOrEqual(0.075)
  })

  it('where a narrowed run meets one 4° off it, the two join near their point: no spike down the runs', () => {
    // Inside the wall along x = 1: run 1 comes in 4° off its line (not narrowed), run 2 runs along it (narrowed on +x).
    const doc = storeys({}, { w: [1, -5, 1, -10] })
    const r = (4 * Math.PI) / 180
    const nodes = [at(0.3, -7.5), at(1.01 - 0.1 * Math.sin(r), -7 - 0.1 * Math.cos(r)), at(1.01, -7), at(1.01, -6.9)]
    const runs = solidRuns(doc, solid(nodes))
    expect(runs[2].left).toBeLessThan(runs[1].left - 0.005)
    const outlines = solidOutlines(doc, solid(nodes))
    /** A point's distance from the run from p to q. */
    const fromRun = (x: Vec2, p: Vec2, q: Vec2) => {
      const [dx, dz] = [q.x - p.x, q.z - p.z]
      const t = Math.max(0, Math.min(1, ((x.x - p.x) * dx + (x.z - p.z) * dz) / (dx * dx + dz * dz)))
      return Math.hypot(x.x - p.x - dx * t, x.z - p.z - dz * t)
    }
    // Run 1's corners where it meets run 2 (its start is a real 60° turn, mitred out of reach of this), and all of run 2's.
    for (const c of [outlines[1][1], outlines[1][2]]) expect(fromRun(c, nodes[1], nodes[2])).toBeLessThanOrEqual(0.0751)
    for (const c of outlines[2]) expect(fromRun(c, nodes[2], nodes[3])).toBeLessThanOrEqual(0.0751)
    expect(outlines[2][0]).toEqual({ x: close(outlines[1][1].x), z: close(outlines[1][1].z) })
  })

  it('leaves a curve’s last runs, slantwise into the wall, to R8: no jog between runs', () => {
    // The last run lies inside the wall along x = 1 (faces 0.925, 1.075), 22° off its line.
    const doc = storeys({}, { w: [1, -5, 1, -10] })
    const runs = solidRuns(doc, solid([at(0.7, -7.6), at(0.93, -7.0), at(0.97, -6.9)]))
    expect(runs[1]).toEqual(runs[0])
  })

  it('leaves a run crossing the wall, or ending in it, to R4 and R8', () => {
    const doc = tall()
    const crossing = solid([at(2, -1), at(2, -5)])
    expect(solidOutlines(doc, crossing)).toEqual(solidOutlines(storeys({}), crossing))
  })
})

describe('second review of R8, R10 and joins (v43)', () => {
  const lerp = (p: Vec2, q: Vec2, s: number) => at(p.x + (q.x - p.x) * s, p.z + (q.z - p.z) * s)
  /** Points over each quad, its corners and edges included. */
  const samples = (q: Vec2[]) => {
    const out: Vec2[] = []
    for (let i = 0; i <= 40; i++) for (let j = 0; j <= 40; j++) out.push(lerp(lerp(q[0], q[1], i / 40), lerp(q[3], q[2], i / 40), j / 40))
    return out
  }
  const worst = (outlines: Vec2[][], f: (p: Vec2) => number) => Math.max(0, ...outlines.flatMap(samples).map(f))
  /** Past x = 1.075 beside the wall along x = 1 from z = -5 to -10. */
  const besideFar = (p: Vec2) => (p.z <= -5.001 && p.z >= -10 ? p.x - 1.075 : 0)

  it('keeps a real 90° corner over a thick wall below on the wall’s faces', () => {
    const doc = storeys({ s: [0, 0, 4, 0] })
    doc.walls.s.thickness = 0.3
    const [first] = solidOutlines(doc, solid([at(0, 0), at(4, 0), at(4, 0.2)]))
    expect(first[1]).toEqual({ x: close(4.075), z: close(-0.15) })
  })

  it('keeps a real corner on a thick wall below’s faces when the return after it is too short to keep its own (third review)', () => {
    // The return, shorter than half the wall's thickness, folds whatever its corner: it ends square, the corner stays.
    const doc = storeys({ s: [0, 0, 4, 0] })
    doc.walls.s.thickness = 0.4
    const [first] = solidOutlines(doc, solid([at(0, 0), at(4, 0), at(4, 0.05)]))
    expect(first[1]).toEqual({ x: close(4.075), z: close(-0.2) })
    expect(first[2]).toEqual({ x: close(3.925), z: close(0.2) })
  })

  it('stops an end a little past a wall’s free end at the far face beside the wall', () => {
    const doc = storeys({}, { w: [1, -5, 1, -10] })
    expect(worst(solidOutlines(doc, solid([at(0.5, -7), at(1.05, -4.95)])), besideFar)).toBeLessThanOrEqual(1e-6)
    expect(worst(solidOutlines(doc, solid([at(0.9, -4), at(1.06, -5.2)])), besideFar)).toBeLessThanOrEqual(1e-6)
  })

  it('stops an end at the convex face of a curved wall, between two of its pieces too', () => {
    const doc = storeys({}, { c: [0, -5, 0, -10] })
    doc.walls.c.bulge = 0.4
    const radius = (2.5 ** 2 + 0.4 ** 2) / 0.8
    const centre = at(radius - 0.4, -7.5)
    const pastConvex = (p: Vec2) => radius + 0.075 - Math.hypot(p.x - centre.x, p.z - centre.z)
    expect(worst(solidOutlines(doc, solid([at(-0.2169, -8.5667), at(-0.4177, -8.2207)])), (p) => -pastConvex(p))).toBeLessThanOrEqual(1e-6)
  })

  it('a short last run into an L corner stays inside both walls', () => {
    const doc = storeys({}, { A: [0, 0, 5, 0], B: [0, 0, 0, 5] })
    const out = (p: Vec2) => Math.max(p.z >= 0.001 && p.z <= 5 ? -0.075 - p.x : 0, p.x >= 0.001 && p.x <= 5 ? -0.075 - p.z : 0)
    expect(worst(solidOutlines(doc, solid([at(2, 1.5), at(0.3, 0.15), at(0, 0), at(-0.07, -0.07)])), out)).toBeLessThanOrEqual(1e-6)
  })

  it('R10 never folds a body: one placed wholly outside the wall by a floor edge stays as it was', () => {
    const doc = storeys({ t: [0, -3, 6, -3] })
    doc.walls.t.height = 6
    doc.floors.f = floor('f', [at(0, -3.25), at(6, -3.25), at(6, 2), at(0, 2)])
    const [run] = solidRuns(doc, solid([at(1, -3), at(4, -3)]))
    expect(run.left + run.right).toBeGreaterThan(0)
  })
})

describe('third review of R8 (v43)', () => {
  /** A point's distance from the run from p to q. */
  const fromRun = (x: Vec2, p: Vec2, q: Vec2) => {
    const [dx, dz] = [q.x - p.x, q.z - p.z]
    const t = Math.max(0, Math.min(1, ((x.x - p.x) * dx + (x.z - p.z) * dz) / (dx * dx + dz * dz)))
    return Math.hypot(x.x - p.x - dx * t, x.z - p.z - dz * t)
  }

  it('leaves the body of a railing that ends just outside a wall’s face, from past its end, as it is', () => {
    const nodes = [at(0.905, -5.39), at(0.94, -4.99), at(0.94, -3)]
    const doc = storeys({}, { w: [1, -5, 1, -10] })
    expect(solidOutlines(doc, solid(nodes))).toEqual(solidOutlines(storeys({}), solid(nodes)))
  })

  it('leaves a railing inside the walls as it is, its last point in their corner or just past a wall’s end', () => {
    const corner = storeys({}, { A: [0, 0, 5, 0], B: [0, 0, 0, 5] })
    const inA = [at(0.5333, -0.0233), at(0.4342, -0.0095), at(0.3344, -0.0037), at(0.2344, -0.0059), at(0.1349, -0.016), at(0.0366, -0.0341), at(-0.06, -0.06)]
    const outlines = solidOutlines(corner, solid(inA))
    outlines.forEach((q, i) => q.forEach((c) => expect(fromRun(c, inA[i], inA[i + 1])).toBeLessThanOrEqual(0.3)))
    // No run folded onto a point: each keeps a body.
    for (const q of outlines) expect(Math.abs(signedArea(q))).toBeGreaterThan(0.005)
    // Just past a wall's free end, the same.
    const wall = storeys({}, { w: [1, -5, 1, -10] })
    const inW = [at(0.9523, -5.6649), at(0.9715, -5.497), at(0.9826, -5.3291), at(0.9822, -5.1612), at(0.9737, -4.9933)]
    solidOutlines(wall, solid(inW)).forEach((q, i) => q.forEach((c) => expect(fromRun(c, inW[i], inW[i + 1])).toBeLessThanOrEqual(0.3)))
  })

  it('keeps a short run narrowed into a wall joined to the run before it, at a real turn (R10 with item 4)', () => {
    // The second run lies in the wall along its west face, narrowed to it: its mitre with the first, deeper run would
    // reach past its end, so the two meet on the turn's bisector, both at the same corner.
    const nodes = [at(0.6912, -5.8399), at(0.9274, -5.1288), at(0.9255, -4.9153)]
    const [first, second] = solidOutlines(storeys({}, { w: [1, -5, 1, -10] }), solid(nodes))
    expect(second[0]).toEqual(first[1])
    expect(second[3]).toEqual(first[2])
    // Nothing past the railing's end along its last run, and both runs keep their way round.
    const u = { x: nodes[2].x - nodes[1].x, z: nodes[2].z - nodes[1].z }
    for (const c of [...first, ...second]) expect((c.x - nodes[2].x) * u.x + (c.z - nodes[2].z) * u.z).toBeLessThanOrEqual(1e-9)
    expect(signedArea(first) * signedArea(second)).toBeGreaterThan(0)
  })

  it('reads a point just outside a curved wall’s convex face as clear of it, at the joints of its pieces too (R8)', () => {
    // Wall c bulges 0.4 m on a 4 m chord: radius 5.2 about (2, 4.8). The railing comes from 2 mm outside its convex face.
    const doc = storeys({}, { c: [0, 0, 4, 0] })
    doc.walls.c.bulge = 0.4
    const centre = at(2, 4.8)
    const outlines = solidOutlines(doc, solid([at(2.1844881685255078, -0.47187583362193014), at(1.8548255461542653, -0.43615480046776106), at(1.7488705680001855, -0.3464727241762321)]))
    const nearest = Math.min(...outlines.flat().map((p) => Math.hypot(p.x - centre.x, p.z - centre.z)))
    expect(nearest).toBeGreaterThanOrEqual(5.2 - 0.075 - 0.001)
  })

  it('stops at the far face of a wall an end lies in when it comes from inside another wall, beside the first (R8)', () => {
    // From inside wall A, through the stem B of the T (beside A, north of its faces), back into A: A's far face is south.
    const doc = storeys({}, { A: [0, 0, 5, 0], B: [2.5, 0, 2.5, 4] })
    const outlines = solidOutlines(doc, solid([at(1.8310880987826343, 0.05288957505960003), at(2.43158376698649, 0.1467055625342692), at(3.055745450223678, -0.03448723626066338)]))
    expect(Math.min(...outlines.flat().filter((p) => p.x > 0.001 && p.x < 4.999).map((p) => p.z))).toBeGreaterThanOrEqual(-0.075 - 1e-6)
  })

  it('keeps a run inside a wall inside its faces where a neighbour out of the wall joins it (R10 over item 4 and the fold join)', () => {
    // Run 2 lies along the wall, narrowed into it (R10); its neighbours come in from outside. Where the two join, the
    // narrowed side keeps its line and the other side meets it there.
    const thin = storeys({}, { w: [0, 0, 4, 0] })
    thin.walls.w.thickness = 0.1
    const a = solidOutlines(thin, solid([at(1.9313, -0.0318), at(1.9813, 0.0195), at(2.0313, -0.0092), at(3.2313, -0.0148), at(3.2813, 0.0225), at(3.584, 1.7404)]))
    for (const c of a[2]) expect(Math.abs(c.z)).toBeLessThanOrEqual(0.05)
    const T = storeys({}, { w: [0, 0, 4, 0], e: [2, 0, 2, 3] })
    const b = solidOutlines(T, solid([at(1.1727, -0.0639), at(1.7727, -0.0393), at(2.9727, -0.0361), at(3.1727, 0.0023)]))
    for (const c of b[1]) expect(Math.abs(c.z)).toBeLessThanOrEqual(0.075)
    // A turn of under 10° into a run narrowed into the wall (item 4's join).
    const c = solidOutlines(T, solid([at(1.3478, -1.1056), at(0.9428, 0.0276), at(1.1428, -0.0463), at(1.7428, -0.0667), at(2.9428, 0.0092), at(3.1428, 0.0275), at(3.7147, 1.6191)]))
    expect(c[2][1].z).toBeGreaterThanOrEqual(-0.075)
  })

  it('leaves a railing doubling back on itself square at the turn, its runs whole, a short run kept in a wall before it', () => {
    // A wall of the level along z = -11 under the short runs east (narrowed into it); then the railing turns back west.
    const doc = storeys({}, { t: [1.5, -11, 3, -11] })
    const nodes = [at(1.9, -10.995), at(1.95, -10.999), at(2, -11), at(-10, -11)]
    // Every run's left corners on its left, its right corners on its right: no side crosses over (a half-turn is no
    // gentle bend, so the run back keeps its own square end).
    solidOutlines(doc, solid(nodes)).forEach((q, i) => {
      const [a, b] = [nodes[i], nodes[i + 1]]
      const side = (c: Vec2) => (c.x - a.x) * (b.z - a.z) - (c.z - a.z) * (b.x - a.x)
      for (const k of [0, 1]) expect(side(q[k])).toBeGreaterThan(0)
      for (const k of [2, 3]) expect(side(q[k])).toBeLessThan(0)
    })
  })

  it('ends square, rather than on a near face behind the side’s other corner, and keeps the turn before joined (R4)', () => {
    // The last run's left side crosses the wall's near face just after the turn: an end on that face would fold the run.
    const nodes = [at(0.795, -6.059), at(0.854, -5.214), at(0.978, -4.936)]
    const [first, second] = solidOutlines(storeys({}, { w: [1, -5, 1, -10] }), solid(nodes))
    expect(second[0]).toEqual(first[1])
    expect(second[3]).toEqual(first[2])
    expect(signedArea(first) * signedArea(second)).toBeGreaterThan(0)
  })
})
