import { describe, expect, it } from 'vitest'
import type { Vec2 } from '../../core/types'
import { layRuns, RunLookup, type LaidFace, type PlanFace } from './runs'

const v = (x: number, z: number): Vec2 => ({ x, z })
/** u at a plan point on a laid face */
const uOn = (face: LaidFace, p: Vec2) => face.c + p.x * face.d.x + p.z * face.d.z
/** A face from a to b facing +z (toward you, looking down -z): u grows to your right, along +x. */
const facingZ = (a: Vec2, b: Vec2): PlanFace => ({ a, b, facing: v(0, 1) })

/** Chords of a circle round the origin, facing out, from angle `from` to `to` (radians) in `count` pieces. */
function arc(radius: number, from: number, to: number, count: number): PlanFace[] {
  return Array.from({ length: count }, (_, k) => {
    const [s, t] = [from + ((to - from) * k) / count, from + ((to - from) * (k + 1)) / count]
    const mid = (s + t) / 2
    return { a: v(radius * Math.cos(s), radius * Math.sin(s)), b: v(radius * Math.cos(t), radius * Math.sin(t)), facing: v(Math.cos(mid), Math.sin(mid)) }
  })
}

describe('layRuns (SPEC v43 J2)', () => {
  it('lays a face on its own at its place: u to your right as you face it, from the house’s origin', () => {
    const [face] = layRuns([facingZ(v(3, 1), v(5, 1))])
    expect(face.d).toEqual(v(1, 0))
    expect(face.c).toBe(0)
    expect(uOn(face, v(4, 1))).toBe(4)
    // Given the other way round, the same.
    expect(layRuns([facingZ(v(5, 1), v(3, 1))])[0].a).toEqual(v(3, 1))
  })

  it('runs u on through faces in line, and starts again at a real corner', () => {
    const faces = layRuns([facingZ(v(0, 0), v(2, 0)), facingZ(v(2, 0), v(5, 0)), { a: v(5, 0), b: v(5, -3), facing: v(1, 0) }])
    expect(faces[0].run).toBe(faces[1].run)
    expect(faces[2].run).not.toBe(faces[0].run)
    expect(faces.map((face) => face.c)).toEqual([0, 0, 0])
  })

  it('carries u on round a bend under a real corner, the longest face at its place', () => {
    const bend = { x: Math.cos(Math.PI / 6), z: -Math.sin(Math.PI / 6) }
    const end = v(4 + 3 * bend.x, 3 * bend.z)
    const faces = layRuns([facingZ(v(0, 0), v(4, 0)), { a: v(4, 0), b: end, facing: v(-bend.z, bend.x) }])
    expect(faces[0].run).toBe(faces[1].run)
    expect(faces[0].c).toBe(0)
    expect(uOn(faces[1], v(4, 0))).toBeCloseTo(uOn(faces[0], v(4, 0)), 9)
    expect(uOn(faces[1], end) - uOn(faces[1], v(4, 0))).toBeCloseTo(3, 9)
  })

  it('runs u round a curve at its length, and on along the straight face it leaves by', () => {
    // A quarter circle of radius 2 from (2, 0) round to (0, 2), facing out, then straight on to (-3, 2).
    const curve = arc(2, 0, Math.PI / 2, 30)
    const faces = layRuns([...curve, { a: v(0, 2), b: v(-3, 2), facing: v(0, 1) }])
    expect(new Set(faces.map((face) => face.run)).size).toBe(1)
    const ordered = [...faces].sort((p, q) => p.at - q.at)
    for (let k = 1; k < ordered.length; k++) expect(uOn(ordered[k], ordered[k].a)).toBeCloseTo(uOn(ordered[k - 1], ordered[k - 1].b), 9)
    // Facing out, u runs to your right: from the straight face's far end, then down round the curve to (2, 0).
    expect(ordered[0].a).toEqual(v(-3, 2))
    // The straight face is the longest: it lies at its place.
    expect(ordered[0].c).toBeCloseTo(0, 9)
    const span = uOn(ordered.at(-1)!, ordered.at(-1)!.b) - uOn(ordered[0], ordered[0].a)
    expect(span).toBeCloseTo(3 + 30 * 2 * 2 * Math.sin(Math.PI / 120), 9)
  })

  it('closes a run round a circle with one break, where its longest face starts', () => {
    const faces = layRuns(arc(3, 0, 2 * Math.PI, 40))
    expect(new Set(faces.map((face) => face.run)).size).toBe(1)
    const ordered = [...faces].sort((p, q) => p.at - q.at)
    let breaks = 0
    for (let k = 0; k < ordered.length; k++) {
      const [p, q] = [ordered[k], ordered[(k + 1) % ordered.length]]
      if (Math.abs(uOn(q, q.a) - uOn(p, p.b)) > 1e-6) breaks++
    }
    expect(breaks).toBe(1)
    expect(faces.every((face) => !face.open[0] && !face.open[1])).toBe(true)
  })

  it('agrees between straight faces in one plane that are not one run (a shorter over a longer; two parted by a crossing)', () => {
    const lower = layRuns([facingZ(v(-1, 0), v(9, 0))])
    const upper = layRuns([facingZ(v(2, 0), v(5, 0))])
    const parted = layRuns([facingZ(v(0, 0), v(3.9, 0)), facingZ(v(4.1, 0), v(8, 0))])
    expect(parted[0].run).not.toBe(parted[1].run)
    for (const p of [v(2.5, 0), v(4.5, 0), v(7, 0)]) {
      const u = uOn(lower[0], p)
      expect(uOn(upper[0], p)).toBeCloseTo(u, 12)
      for (const face of parted) expect(uOn(face, p)).toBeCloseTo(u, 12)
    }
  })
})

describe('RunLookup (SPEC v43 J2)', () => {
  const curve = arc(2, 0, Math.PI / 2, 30)
  const faces = layRuns([...curve, { a: v(0, 2), b: v(-3, 2), facing: v(0, 1) }])
  const runs = new RunLookup(faces)

  it('finds the face a triangle lies in: facing its way, within 3 mm, and reaching into it', () => {
    expect(runs.find(v(0, 1), [v(-1, 2.002), v(-2, 2.002)])).not.toBeNull()
    expect(runs.find(v(0, 1), [v(-1, 2.005), v(-2, 2.005)])).toBeNull()
    expect(runs.find(v(0, -1), [v(-1, 2), v(-2, 2)])).toBeNull()
    expect(runs.find(v(Math.sin(0.15), Math.cos(0.15)), [v(-1, 2), v(-2, 2)])).not.toBeNull()
    expect(runs.find(v(Math.sin(0.2), Math.cos(0.2)), [v(-1, 2), v(-2, 2)])).toBeNull()
  })

  it('carries an open end on by up to a metre (an overhang), and no further', () => {
    const past = runs.find(v(0, 1), [v(-3.4, 2), v(-3.8, 2)])
    expect(past).not.toBeNull()
    expect(runs.find(v(0, 1), [v(-4.2, 2), v(-4.6, 2)])).toBeNull()
  })

  it('finds for a curve’s own chords, cut anywhere, a face giving the run’s u at their middles (within half a millimetre)', () => {
    // Another part's edge on the same curve, its 3° chords falling between the run's; and a railing's, 8° and 5 mm in.
    for (const chord of [...arc(2, 0.05, Math.PI / 2 - 0.05, 28), ...arc(2, 0.05, Math.PI / 2 - 0.05, 10)]) {
      const n = chord.facing
      const size = Math.hypot(n.x, n.z)
      const face = runs.find({ x: n.x / size, z: n.z / size }, [chord.a, chord.b])
      expect(face).not.toBeNull()
      for (const p of [{ x: (chord.a.x + chord.b.x) / 2, z: (chord.a.z + chord.b.z) / 2 }]) {
        const angle = Math.atan2(p.z, p.x)
        // The run's u at the same angle, read off its own chord there.
        const own = faces.find((f) => {
          const [s, t] = [Math.atan2(f.a.z, f.a.x), Math.atan2(f.b.z, f.b.x)]
          return Math.min(s, t) <= angle + 1e-9 && angle <= Math.max(s, t) + 1e-9
        })!
        const onRun = { x: 2 * Math.cos(angle), z: 2 * Math.sin(angle) }
        // An 8° chord's middle stands 5 mm in from the curve, where the face found by it may be the next one's.
        expect(Math.abs(uOn(face!, p) - uOn(own, onRun))).toBeLessThan(5e-4)
      }
    }
  })
})

describe('runs in one plane (SPEC v43 J2)', () => {
  it('shifts a run so its face agrees with another run’s in the same plane, the run with the longest face kept', () => {
    // A long straight face on its own; beside it in line, a run that bends 30° (its longest face, the bent one, laid first).
    const bend = { x: Math.cos(Math.PI / 6), z: Math.sin(Math.PI / 6) }
    const laid = layRuns([
      facingZ(v(-9, 0), v(-0.1, 0)),
      facingZ(v(0.1, 0), v(2, 0)),
      { a: v(2 + 5 * bend.x, -5 * bend.z), b: v(2, 0), facing: v(bend.z, bend.x) },
    ])
    const [long, straight] = [laid.find((f) => f.a.x === -9)!, laid.find((f) => f.a.x === 0.1)!]
    expect(long.run).not.toBe(straight.run)
    expect(uOn(straight, v(1, 0))).toBeCloseTo(uOn(long, v(1, 0)), 9)
    // The bent run carries the shift on round its bend.
    const bent = laid.find((f) => f.run === straight.run && f !== straight)!
    expect(uOn(bent, v(2, 0))).toBeCloseTo(uOn(straight, v(2, 0)), 9)
  })

  it('lines runs up with runs already laid in the same plane (a floor’s edge with the walls’)', () => {
    // The walls' run: a straight face, then one bent 30° and longer, at its place (so the straight one is not).
    const walls = layRuns([facingZ(v(0, 0), v(3, 0)), { a: v(3, 0), b: v(3 + 5 * Math.cos(Math.PI / 6), -2.5), facing: v(0.5, Math.cos(Math.PI / 6)) }])
    expect(walls.find((f) => f.a.x === 0)!.c).not.toBeCloseTo(0, 3)
    const edges = layRuns([facingZ(v(-1, 0), v(3.5, 0))], [new RunLookup(walls)])
    expect(uOn(edges[0], v(1, 0))).toBeCloseTo(uOn(walls.find((f) => f.a.x === 0)!, v(1, 0)), 9)
  })
})

describe('u past a run’s end (SPEC v43 J2: carried on for an overhang)', () => {
  it('finds for a face reaching far past the run the face it lies in, not a curve’s chord nearer its far end', () => {
    // A straight face along z (facing +x), then the run curving away; a long part face along the straight one's line,
    // its far corner 7 m past where the straight face ends, beside the curve.
    const straight = { a: v(11, 9), b: v(11, 3), facing: v(1, 0) }
    const curve = arc(3, -Math.PI / 2, 0, 30).map(({ a, b, facing }) => ({ a: v(a.x + 8, a.z + 3), b: v(b.x + 8, b.z + 3), facing }))
    const laid = layRuns([straight, ...curve])
    const runs = new RunLookup(laid)
    const corners = [v(11, 9), v(11, -4)]
    const found = runs.find(v(1, 0), corners)!
    const line = laid.find((f) => f.a.z === 9 || f.b.z === 9)!
    expect(found).toBe(line)
  })
})

describe('runs laid from runs laid before (SPEC v43 J2: one source of u per face)', () => {
  // The walls: a straight face along z = 0 from x 0 to 4, and another from x 8 to 12, each a run of its own and each at
  // its place (c = 0). The edge: along the first wall, round a shallow bay back from it (an arc of radius 4.25, 0.5 m
  // deep, leaving and meeting the walls 28° off), on along the second: round the bay is 4.17 m against the 4 m straight
  // across, so it comes back out of step.
  const walls = new RunLookup(layRuns([facingZ(v(0, 0), v(4, 0)), facingZ(v(8, 0), v(12, 0))]))
  const [R, half] = [4.25, Math.asin(2 / 4.25)]
  const onBay = (t: number) => v(6 + R * Math.sin(t), R - 0.5 - R * Math.cos(t))
  const bay = Array.from({ length: 24 }, (_, k) => {
    const [s, t] = [-half + (2 * half * k) / 24, -half + (2 * half * (k + 1)) / 24]
    const mid = onBay((s + t) / 2)
    return { a: onBay(s), b: onBay(t), facing: v(6 - mid.x, R - 0.5 - mid.z) }
  })
  const edge = [facingZ(v(0, 0), v(4, 0)), ...bay, facingZ(v(8, 0), v(12, 0))]

  it('takes u where it lies in them, carries it on between, and starts again once, where it comes back out of step', () => {
    const laid = layRuns(edge, [walls])
    const first = laid.find((f) => f.a.x === 0)!
    const last = laid.find((f) => f.a.x === 8)!
    expect(new Set(laid.map((f) => f.run)).size).toBe(1)
    expect(uOn(first, v(2, 0))).toBeCloseTo(2, 9)
    expect(uOn(last, v(10, 0))).toBeCloseTo(10, 9)
    // On out of the first wall's face: the bay's first chord carries the wall's u on from its joint.
    const out = laid.find((f) => Math.hypot(f.a.x - 4, f.a.z) < 1e-9)!
    expect(uOn(out, v(4, 0))).toBeCloseTo(4, 9)
    // Each joint round the bay agrees, and the one break is where it comes back.
    for (const face of laid.filter((f) => f !== last)) {
      const next = laid.find((f) => Math.hypot(f.a.x - face.b.x, f.a.z - face.b.z) < 1e-9)
      if (next && next !== last) expect(uOn(next, next.a)).toBeCloseTo(uOn(face, face.b), 9)
    }
    expect(laid.filter((f) => f.breaks)).toEqual([last])
  })

  it('carries u on along a run that lies in none of them from where it leaves one, and back to its start', () => {
    // Only the bay and the second wall's line: the bay takes the wall's u back from its end.
    const laid = layRuns([...bay, facingZ(v(8, 0), v(12, 0))], [walls])
    const last = laid.find((f) => f.a.x === 8)!
    const end = laid.find((f) => Math.hypot(f.b.x - 8, f.b.z) < 1e-9)!
    expect(uOn(end, v(8, 0))).toBeCloseTo(uOn(last, v(8, 0)), 9)
    expect(laid.some((f) => f.breaks)).toBe(false)
  })
})

describe('runs found and seeded where they lie (v43 review)', () => {
  it('finds a face that a long piece overlaps along it, whatever cells its middle and ends are in', () => {
    const wall = layRuns([facingZ(v(13, 0), v(17, 0))])
    const lookup = new RunLookup(wall)
    expect(lookup.find(v(0, 1), [v(0, 0), v(40, 0)])).toBe(wall[0])
    // A 40 m slab edge in its plane takes its u, not its own.
    const [edge] = layRuns([facingZ(v(0, 0), v(40, 0))], [lookup])
    expect(edge.from).toBe(wall[0])
    expect(uOn(edge, v(15, 0))).toBeCloseTo(uOn(wall[0], v(15, 0)), 9)
  })

  it('carries u on into a piece that touches the run only at its joint and turns away, with no break', () => {
    const lookup = new RunLookup(layRuns([facingZ(v(-1, 0), v(10, 0))]))
    const t = Math.tan((5 * Math.PI) / 180)
    const laid = layRuns([facingZ(v(0, 0), v(2, 0)), { a: v(2, 0), b: v(4, 2 * t), facing: v(-2 * t, 2) }], [lookup])
    const [p, q] = [laid.find((f) => f.source === 0)!, laid.find((f) => f.source === 1)!]
    expect(uOn(q, v(2, 0))).toBeCloseTo(uOn(p, v(2, 0)), 9)
    expect(laid.some((f) => f.breaks)).toBe(false)
  })

  it('lines up runs in one plane where they meet, for faces a hair apart in the way they face far from the origin', () => {
    // Two runs ten metres out, 0.8 m apart along, the second turned 1.5 mrad: one plane within a millimetre and SAME_TURN.
    const turn = 0.0015
    const laid = layRuns([facingZ(v(-4, 10), v(-0.5, 10)), { a: v(0.3, 10), b: v(4, 10 + 3.7 * turn), facing: v(-turn, 1) }])
    const [a, b] = [laid.find((f) => f.source === 0)!, laid.find((f) => f.source === 1)!]
    expect(a.run).not.toBe(b.run)
    expect(uOn(b, b.a)).toBeCloseTo(uOn(a, b.a), 4)
  })
})
