import { describe, expect, it } from 'vitest'
import type { FitWall } from './fitCheck'
import { type FitFace, fitSeams, runBreaksSeen } from './fitSeams'

/**
 * An upright rectangle as two triangles: from (x0, z0) to (x1, z1) on the plan, y0 to y1 up, its texture place u from
 * `u0` metres at the first end, v = y (both in metres of a 2 m tile unless `tile` says otherwise). It faces right of the
 * direction (x0, z0) to (x1, z1) (normal (-dz, dx)).
 */
function quad(key: string, paint: string, [x0, z0, x1, z1]: number[], [y0, y1]: number[], u0 = 0, tile = 2, v0 = 0): FitFace {
  const length = Math.hypot(x1 - x0, z1 - z0)
  const p = [
    [x0, y0, z0, u0, y0 + v0],
    [x1, y0, z1, u0 + length, y0 + v0],
    [x1, y1, z1, u0 + length, y1 + v0],
    [x0, y1, z0, u0, y1 + v0],
  ]
  const order = [0, 1, 2, 0, 2, 3]
  return {
    key,
    paint,
    triangles: order.flatMap((i) => p[i].slice(0, 3)),
    // in tiles: metres over the tile size
    texture: order.flatMap((i) => [p[i][3] / tile, p[i][4] / tile]),
  }
}

const wallX: FitWall = { id: 'w', points: [{ x: 11, z: 0 }, { x: 11, z: -5 }], left: 0.075, right: 0.075, bottom: 0, top: 6 }

describe('seams (v43 J1): where two parts meet in a line', () => {
  it('finds a slab edge standing 2 mm proud of the wall face under it (meeting along an edge, one above the other)', () => {
    const wall = quad('wall:w', 'stone', [11.075, 0, 11.075, -5], [0, 3])
    const edge = quad('floor:f', 'stone', [11.077, 0, 11.077, -5], [3, 3.2])
    const found = fitSeams([wall, edge], [])
    expect(found.filter((s) => s.kind === 'proud')).toEqual([expect.objectContaining({ a: 'wall:w', b: 'floor:f', by: expect.closeTo(0.002, 6) })])
  })

  it('finds flicker where two parts’ faces overlap less than half a millimetre apart, and only that', () => {
    const wall = quad('wall:w', 'stone', [11.075, 0, 11.075, -5], [0, 3.2])
    const edge = quad('floor:f', 'oak', [11.0752, -1, 11.0752, -4], [3, 3.2])
    const found = fitSeams([wall, edge], [])
    expect(found.map((s) => [s.kind, s.by])).toEqual([['flicker', expect.closeTo(0.0002, 6)]])
  })

  it('finds a proud face overlapping another 2 mm in front of it', () => {
    const wall = quad('wall:w', 'stone', [11.075, 0, 11.075, -5], [0, 3.2])
    // Its pattern runs on from the wall's (u from 1 at z = -1), so only the offset shows.
    const edge = quad('floor:f', 'stone', [11.077, -1, 11.077, -4], [3, 3.2], 1)
    expect(fitSeams([wall, edge], []).map((s) => s.kind)).toEqual(['proud'])
  })

  it('finds nothing between faces a real step apart (over a centimetre), facing other ways, or flush and continuing', () => {
    const wall = quad('wall:w', 'stone', [11.075, 0, 11.075, -5], [0, 3])
    expect(fitSeams([wall, quad('floor:f', 'stone', [11.1, 0, 11.1, -5], [3, 3.2])], [])).toEqual([])
    expect(fitSeams([wall, quad('floor:f', 'stone', [11.077, -5, 11.077, 0], [3, 3.2])], [])).toEqual([])
    expect(fitSeams([wall, quad('floor:f', 'stone', [11.075, 0, 11.075, -5], [3, 3.2])], [])).toEqual([])
  })

  it('leaves out a face inside a wall’s body, where the wall hides it', () => {
    // A slab edge 1 mm inside the face of a wall rising past it, overlapping the wall's own face 0.7 mm in front.
    const tall = quad('wall:w', 'stone', [11.075, 0, 11.075, -5], [0, 6])
    const hidden = quad('floor:f', 'stone', [11.0743, -1, 11.0743, -4], [3, 3.2])
    expect(fitSeams([tall, hidden], [wallX])).toEqual([])
  })

  it('finds a pattern break between two faces of one paint side by side, and none where the pattern runs on', () => {
    const a = quad('wall:a', 'stone', [0, 0, 3, 0], [0, 3])
    expect(fitSeams([a, quad('wall:b', 'stone', [3, 0, 6, 0], [0, 3], 3)], [])).toEqual([])
    // u starts again at 0: 3 m off, 1 m modulo the 2 m tile.
    const broken = fitSeams([a, quad('wall:b', 'stone', [3, 0, 6, 0], [0, 3], 0)], [])
    expect(broken).toEqual([expect.objectContaining({ kind: 'pattern', by: expect.closeTo(1, 6) })])
    // A whole tile off is no break.
    expect(fitSeams([a, quad('wall:b', 'stone', [3, 0, 6, 0], [0, 3], 5)], [])).toEqual([])
  })

  it('leaves out a break where a closed run starts again (SPEC v43 J2), facing its way, and lists it', () => {
    const a = quad('wall:a', 'stone', [0, 0, 3, 0], [0, 3])
    const b = quad('wall:b', 'stone', [3, 0, 6, 0], [0, 3], 0)
    const at = { x: 3, z: 0.004, n: { x: 0, z: 1 }, y: [0, 3] as [number, number], part: 'wall:b' }
    expect(fitSeams([a, b], [], [at])).toEqual([])
    // Every point the two meet at is listed.
    expect(runBreaksSeen.length).toBeGreaterThan(0)
    for (const seen of runBreaksSeen) expect(seen).toEqual(expect.objectContaining({ a: 'wall:a', b: 'wall:b', by: expect.closeTo(1, 6) }))
    // Turned away, or more than a centimetre off along the face: still a break.
    expect(fitSeams([a, b], [], [{ ...at, n: { x: 1, z: 0 } }]).map((s) => s.kind)).toEqual(['pattern'])
    expect(fitSeams([a, b], [], [{ ...at, x: 3.02 }]).map((s) => s.kind)).toEqual(['pattern'])
    // Above or below the faces whose run starts there (another storey), or recorded by neither part: still a break.
    expect(fitSeams([a, b], [], [{ ...at, y: [6, 9] }]).map((s) => s.kind)).toEqual(['pattern'])
    expect(fitSeams([a, b], [], [{ ...at, part: 'floor:f' }]).map((s) => s.kind)).toEqual(['pattern'])
  })

  it('reports a break in v where a run starts again: a run starts again along, not up', () => {
    // u runs on (3 at the joint both sides), v starts again half a metre out.
    const a = quad('railing:a', 'stone', [0, 0, 3, 0], [6, 9], 0)
    const b = quad('floor:b', 'stone', [3, 0, 6, 0], [6, 9], 3, 2, 0.5)
    expect(fitSeams([a, b], [], [{ x: 3, z: 0, n: { x: 0, z: 1 }, y: [6, 9], part: 'floor:b' }]).map((s) => s.kind)).toEqual(['pattern'])
  })

  it('finds a pattern break one above the other (v starting again) and across a gentle bend, not at a real corner', () => {
    const wall = quad('wall:w', 'stone', [0, 0, 4, 0], [0, 3])
    // A slab edge above, its v from its own foot: 3 m off, 1 m modulo 2.
    expect(fitSeams([wall, quad('floor:f', 'stone', [0, 0, 4, 0], [3, 3.2], 0, 2, -3)], []).map((s) => s.kind)).toEqual(['pattern'])
    expect(fitSeams([wall, quad('floor:f', 'stone', [0, 0, 4, 0], [3, 3.2])], [])).toEqual([])
    // A chord of a curve 3° on, u starting again: a break. The same at a 90° corner: none.
    const turn = (deg: number) => [4, 0, 4 + 2 * Math.cos((deg * Math.PI) / 180), -2 * Math.sin((deg * Math.PI) / 180)]
    expect(fitSeams([wall, quad('wall:c', 'stone', turn(3), [0, 3], 1)], []).map((s) => s.kind)).toEqual(['pattern'])
    expect(fitSeams([wall, quad('wall:c', 'stone', turn(90), [0, 3], 1)], [])).toEqual([])
  })

  it('compares patterns only between faces of the same paint, and only where they are textured', () => {
    const a = quad('wall:a', 'stone', [0, 0, 3, 0], [0, 3])
    expect(fitSeams([a, quad('wall:b', 'brick', [3, 0, 6, 0], [0, 3], 0)], [])).toEqual([])
    const plain = { ...quad('wall:b', 'stone', [3, 0, 6, 0], [0, 3], 0), texture: null }
    expect(fitSeams([{ ...a, texture: null }, plain], [])).toEqual([])
  })

  it('finds a pattern break between two chords of one part (a curved wall drawn in pieces)', () => {
    const a = quad('wall:c', 'stone', [0, 0, 2, 0], [0, 3])
    const b = quad('wall:c', 'stone', [2, 0, 4, -0.1], [0, 3], 1)
    expect(fitSeams([a, b], []).map((s) => [s.kind, s.a, s.b])).toEqual([['pattern', 'wall:c', 'wall:c']])
  })

  it('reports each pair of parts once per kind, at its worst', () => {
    const wall = quad('wall:w', 'stone', [11.075, 0, 11.075, -5], [0, 3])
    const edge = quad('floor:f', 'stone', [11.077, 0, 11.077, -2.5], [3, 3.2])
    const more = quad('floor:f', 'stone', [11.078, -2.5, 11.078, -5], [3, 3.2], 2.5)
    const found = fitSeams([wall, edge, more], []).filter((s) => s.kind === 'proud')
    expect(found).toEqual([expect.objectContaining({ by: expect.closeTo(0.003, 6) })])
  })
})

/**
 * A flat rectangle facing up at height y as two triangles, x0..x1 by z0..z1 on the plan; its texture place is (x, z)
 * from (u0, v0) in metres, over a tile of `tile` metres.
 */
function top(key: string, paint: string, [x0, z0, x1, z1]: number[], y: number, u0 = 0, v0 = 0, tile = 2): FitFace {
  // Wound so the normal points up: (x0,z1) → (x1,z1) → (x1,z0) has (b − a) × (c − a) along +y.
  const p = [
    [x0, z1],
    [x1, z1],
    [x1, z0],
    [x0, z0],
  ]
  const order = [0, 1, 2, 0, 2, 3]
  return {
    key,
    paint,
    triangles: order.flatMap((i) => [p[i][0], y, p[i][1]]),
    texture: order.flatMap((i) => [(p[i][0] - x0 + u0) / tile, (p[i][1] - z0 + v0) / tile]),
  }
}

describe('seams on tops (v43 J1): where floors meet floors', () => {
  it('finds a 2 mm step where two floors’ tops meet edge to edge', () => {
    const room = top('room:r', 'oak', [0, 0, 4, 4], 0.01)
    const terrace = top('floor:t', 'oak', [4, 0, 6, 4], 0.008, 4)
    expect(fitSeams([room, terrace], [])).toEqual([expect.objectContaining({ kind: 'proud', by: expect.closeTo(0.002, 6) })])
  })

  it('finds nothing where tops meet flush with the pattern running on, or where a finish patch stands its centimetre', () => {
    const room = top('room:r', 'oak', [0, 0, 4, 4], 0.01)
    expect(fitSeams([room, top('floor:t', 'oak', [4, 0, 6, 4], 0.01, 4)], [])).toEqual([])
    // A patch over the room's floor, a centimetre up (FLOOR_Y over AUTO_FLOOR_Y): its edge is a step by design.
    expect(fitSeams([room, top('floor:p', 'rug', [1, 1, 2, 2], 0.02)], [])).toEqual([])
  })

  it('leaves overlapping tops to the shared-plane finding: no flicker from seams', () => {
    const room = top('room:r', 'oak', [0, 0, 4, 4], 0.01)
    expect(fitSeams([room, top('floor:t', 'stone', [3, 0, 6, 4], 0.0102)], [])).toEqual([])
  })

  it('finds a step where a top’s edge lies over another’s inside, a few millimetres up', () => {
    const room = top('room:r', 'oak', [0, 0, 4, 4], 0.01)
    expect(fitSeams([room, top('floor:t', 'stone', [3, 0, 6, 4], 0.014)], [])).toEqual([expect.objectContaining({ kind: 'proud', by: expect.closeTo(0.004, 6) })])
  })

  it('leaves out a step hidden in a wall’s body', () => {
    // The two meet along x = 11, inside the wall standing on that line.
    const room = top('room:r', 'oak', [7, -5, 11, 0], 0.01)
    const terrace = top('floor:t', 'oak', [11, -5, 13, 0], 0.008, 4)
    expect(fitSeams([room, terrace], [wallX])).toEqual([])
  })

  it('finds a pattern break between two tops of one paint meeting flush', () => {
    const room = top('room:r', 'oak', [0, 0, 4, 4], 0.01)
    const terrace = top('floor:t', 'oak', [4, 0, 6, 4], 0.01, 4.5)
    expect(fitSeams([room, terrace], [])).toEqual([expect.objectContaining({ kind: 'pattern', by: expect.closeTo(0.5, 6) })])
  })
})

describe('seams on tops (v43 J1): what is not read', () => {
  it('reads no undersides and no walls’ tops', () => {
    // A ceiling 4 mm under a slab's underside, both facing down: wound the other way round from `top`.
    const down = (face: FitFace): FitFace => {
      const t = Array.from(face.triangles)
      const x = face.texture ? Array.from(face.texture) : null
      for (let i = 0; i < t.length; i += 9) for (let k = 0; k < 3; k++) [t[i + 3 + k], t[i + 6 + k]] = [t[i + 6 + k], t[i + 3 + k]]
      if (x) for (let i = 0; i < x.length; i += 6) for (let k = 0; k < 2; k++) [x[i + 2 + k], x[i + 4 + k]] = [x[i + 4 + k], x[i + 2 + k]]
      return { ...face, triangles: t, texture: x }
    }
    expect(fitSeams([down(top('room:r:c', 'plaster', [0, 0, 4, 4], 2.996)), down(top('room:r:s', 'plaster', [-1, -1, 5, 5], 3))], [])).toEqual([])
    expect(fitSeams([top('wall:w', 'stone', [4, 0, 4.15, 4], 3.003), top('floor:t', 'oak', [4.15, 0, 6, 4], 3.008)], [])).toEqual([])
  })
})

describe('seams of a part drawn in several paints (v43 J1)', () => {
  it('compares each face by its own paint, not its part’s first', () => {
    // One wall drawn in two paints (its two sides, say); only the stone face meets the stone slab edge.
    const plaster = quad('wall:w', 'plaster', [0, 0, 0, -5], [0, 1])
    const stone = quad('wall:w', 'stone', [11.075, 0, 11.075, -5], [0, 3])
    const edge = quad('floor:f', 'stone', [11.075, 0, 11.075, -5], [3, 3.2], 0.5)
    expect(fitSeams([plaster, stone, edge], []).map((s) => s.kind)).toEqual(['pattern'])
  })
})

describe('a curve leaving a straight face (v43 rule f)', () => {
  // A curve's 3° chords round `centre`, radius `r`, from `from`° to `to`°, as one part; y from y0 to y1. Going round
  // clockwise on the plan (`from` above `to`), they face out from the centre.
  const arc = (key: string, centre: number[], r: number, from: number, to: number, [y0, y1]: number[], out: (k: number) => number = () => 0) =>
    Array.from({ length: Math.round(Math.abs(to - from) / 3) }, (_, k) => {
      const step = Math.sign(to - from) * 3
      const at = (deg: number, extra: number) => [centre[0] + (r + extra) * Math.cos((deg * Math.PI) / 180), centre[1] + (r + extra) * Math.sin((deg * Math.PI) / 180)]
      // A chord pushed `out(k)` along its own normal stays parallel to the chord it was.
      const lift = out(k) / Math.cos(((step / 2) * Math.PI) / 180)
      return quad(key, 'paint', [...at(from + k * step, lift), ...at(from + (k + 1) * step, lift)], [y0, y1])
    })
  const edge = (x: number, z0: number, z1: number) => quad('floor:f', 'paint', [x, z0, x, z1], [3, 3.2])
  const offsets = (faces: FitFace[]) => fitSeams(faces, []).filter((s) => s.kind === 'proud')

  it('finds no step where a curved wall below leaves the straight floor edge it touches', () => {
    // Its outer face 1.075 m round (7, 3), from straight west round to the south-west; the edge runs on along x = 5.925.
    expect(offsets([...arc('wall:c', [7, 3], 1.075, 210, 180, [0, 3]), edge(5.925, -2, 9)])).toEqual([])
  })

  it('finds none where a tall curved wall leaves a floor edge that starts 5 cm past the touch, inside the wall', () => {
    // A tall curved wall on one of the user's houses: its face tangent to x = 11.075 at z = -4, curving in; the edge's face from z = -3.9477.
    expect(offsets([...arc('wall:c', [10, -4], 1.075, 90, 0, [0, 6.2]), edge(11.075, 9, -3.9477)])).toEqual([])
  })

  it('still finds an edge standing 2 mm off the curve all along', () => {
    const proud = offsets([...arc('wall:c', [7, 3], 1.075, 210, 180, [0, 3]), edge(5.923, -2, 9)])
    expect(proud).toEqual([expect.objectContaining({ a: 'wall:c', b: 'floor:f' })])
    expect(proud[0].by).toBeGreaterThanOrEqual(0.002 - 1e-6)
  })

  it('still finds a jog: a curved edge flush on the curve below, one chord of it standing 3 mm out, parallel', () => {
    const wall = arc('wall:c', [7, 3], 1.075, 240, 180, [0, 3])
    const floor = arc('floor:f', [7, 3], 1.075, 240, 180, [3, 3.2], (k) => (k === 13 ? 0.003 : 0))
    expect(offsets([...wall, ...floor])).toEqual([expect.objectContaining({ a: 'wall:c', b: 'floor:f', by: expect.closeTo(0.003, 4) })])
  })

  it('still finds a step beside two wide straight faces turned a degree (not chords of a curve)', () => {
    // A roof's two 1.5 m faces turned 1° from each other, one 3 mm off the wall face it overlaps.
    const turn = (1 * Math.PI) / 180
    const wall = quad('wall:w', 'paint', [0, 0, 0, 1.4], [0, 3])
    const near = quad('roof:r', 'paint', [-0.003, 0, -0.003, 1.5], [2.8, 3.2])
    const far = quad('roof:r', 'paint', [-0.003, 1.5, -0.003 - 1.5 * Math.sin(turn), 1.5 + 1.5 * Math.cos(turn)], [2.8, 3.2])
    expect(offsets([wall, near, far])).toEqual([expect.objectContaining({ a: 'wall:w', b: 'roof:r', by: expect.closeTo(0.003, 5) })])
  })

  it('still finds a jog on a curve whose chords fall between the curve’s below (each takes its own)', () => {
    // Radius 2 m; the edge's chords start half a chord on from the wall's, so each crosses two of them turned 1.5°.
    const wall = arc('wall:c', [7, 3], 2, 240, 180, [0, 3])
    const floor = (out: (k: number) => number) => arc('floor:f', [7, 3], 2, 238.5, 181.5, [3, 3.2], out)
    expect(offsets([...wall, ...floor(() => 0)])).toEqual([])
    expect(offsets([...wall, ...floor((k) => (k === 10 ? 0.003 : 0))])).toEqual([expect.objectContaining({ a: 'wall:c', b: 'floor:f' })])
  })

  it('still finds a straight railing turned a degree off the straight wall it meets (neither part curved)', () => {
    const wall = quad('wall:w', 'paint', [0, 0, 0, 2], [0, 3])
    const turn = (1 * Math.PI) / 180
    const railing = quad('railing:r', 'paint', [0, 0, 0.3 * Math.sin(turn), 0.3 * Math.cos(turn)], [0.5, 1.5])
    expect(offsets([wall, railing])).toEqual([expect.objectContaining({ a: 'wall:w', b: 'railing:r' })])
  })
})

describe('faces back to back (v43)', () => {
  // Two rooms' slabs meeting at x = 4.7 above a wall whose face is at 4.69: each slab's side at the meeting faces the
  // other way, inside the other slab.
  const wall = quad('wall:w', 'paint', [4.69, 1, 4.69, -1], [0, 3.3])
  const left = quad('room:a', 'paint', [4.7, -1, 4.7, 1], [3.3, 3.5])
  const right = quad('room:b', 'paint', [4.7, 1, 4.7, -1], [3.3, 3.5])

  it('finds no seam at a face another part covers back to back: it is inside them', () => {
    expect(fitSeams([wall, left, right], [])).toEqual([])
  })

  it('still finds one at a face only half covered', () => {
    const half = quad('room:a', 'paint', [4.7, -1, 4.7, 0], [3.3, 3.5])
    expect(fitSeams([wall, half, right], []).map((s) => s.kind)).toEqual(['proud'])
  })

  it('still finds the step at a long face covered all but its last centimetre', () => {
    // A 10 m slab side covered back to back but for its last 1 cm, where the wall face beside it steps 3 mm out.
    const long = quad('room:a', 'paint', [4.7, -5, 4.7, 5], [3.3, 3.5])
    const covering = quad('room:b', 'paint', [4.7, 4.99, 4.7, -5], [3.3, 3.5])
    const stepped = quad('wall:w', 'paint', [4.703, 4.9, 4.703, 5], [3.3, 3.5])
    expect(fitSeams([long, covering, stepped], []).some((s) => s.kind === 'proud' && [s.a, s.b].includes('room:a'))).toBe(true)
  })

  it('still finds the step beside a square notch left uncovered in a big face', () => {
    // A 10 m × 3 m face covered back to back but for a 6 cm square at one top corner, where a face 3 mm out meets it.
    const face = quad('wall:a', 'paint', [0, -5, 0, 5], [0, 3])
    const below = quad('wall:b', 'paint', [0, 5, 0, -5], [0, 2.94])
    const beside = quad('wall:b', 'paint', [0, 4.94, 0, -5], [2.94, 3])
    const stepped = quad('floor:s', 'paint', [-0.003, 4.94, -0.003, 6], [2.94, 3])
    expect(fitSeams([face, below, beside, stepped], []).some((s) => [s.a, s.b].includes('wall:a'))).toBe(true)
  })

  it('leaves a face covered all but a strip under half a millimetre wide', () => {
    const short = quad('room:a', 'paint', [4.7, -0.9997, 4.7, 1], [3.3, 3.5])
    expect(fitSeams([wall, short, right], [])).toEqual([])
  })

  it('takes no cover from a face turned a few degrees, half a metre off', () => {
    // A face at x = 0 with a step beside it; another facing nearly the other way, turned 3°, whose plane runs through
    // the origin (as the first's does) but which stands half a metre off it here.
    const face = quad('wall:a', 'paint', [0, 9, 0, 10], [0, 3])
    const t = Math.tan((3 * Math.PI) / 180)
    const turned = quad('wall:b', 'paint', [10 * t, 10, 9 * t, 9], [0, 3])
    const stepped = quad('wall:c', 'paint', [-0.003, 10, -0.003, 11], [0, 3])
    expect(fitSeams([face, turned, stepped], []).some((s) => s.kind === 'proud' && [s.a, s.b].includes('wall:a'))).toBe(true)
  })

  it('leaves a face behind glass seen: glass hides nothing', () => {
    const glass = { ...quad('wall:g', 'glass', [4.7, -1, 4.7, 1], [3.3, 3.5]), seeThrough: true }
    expect(fitSeams([wall, glass, right], []).some((s) => s.kind === 'proud' && [s.a, s.b].includes('room:b'))).toBe(true)
  })

  it('counts a half two parts cover once: the face is still half seen', () => {
    const half = quad('room:a', 'paint', [4.7, -1, 4.7, 0], [3.3, 3.5])
    const again = quad('room:c', 'paint', [4.7, -1, 4.7, 0], [3.3, 3.5])
    expect(fitSeams([wall, half, again, right], []).some((s) => s.kind === 'proud' && s.b === 'room:b')).toBe(true)
  })
})

describe('seams measured where faces overlap (v43 J1)', () => {
  it('finds a long slab edge proud of a short chord of a curved wall beside it, measured at the overlap, not at the far centre', () => {
    // A curved wall's chord, turned 1.5° from the slab edge, overlapping its last 4 mm.
    const chord = quad('wall:c', 'paint', [11.0735, -3.9437, 11.075, -4], [0, 6.2])
    const edge = quad('floor:f', 'paint', [11.077, 9.001, 11.077, -3.948], [3, 3.2])
    const proud = fitSeams([chord, edge], []).filter((s) => s.kind === 'proud')
    expect(proud).toEqual([expect.objectContaining({ by: expect.closeTo(0.0034, 3) })])
  })
})
