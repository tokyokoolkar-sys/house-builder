import { describe, expect, it } from 'vitest'
import type { FitWall } from './fitCheck'
import { type FitFace, fitSeams } from './fitSeams'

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
