// v42 (SPEC v42 rule F1): the fit check on made-up triangles, so that what it reports on a house can be trusted.
import { describe, expect, it } from 'vitest'
import { drawnEnds, fitCheck, railingMisfits, type FitPart, type FitWall } from './fitCheck'

/** A flat rectangle x0…x1 by z0…z1 at height y as two triangles facing up or down. */
function rect(x0: number, z0: number, x1: number, z1: number, y: number, up: boolean): number[] {
  const tris = [
    [x0, z0, x0, z1, x1, z1],
    [x0, z0, x1, z1, x1, z0],
  ]
  return tris.flatMap(([ax, az, bx, bz, cx, cz]) => (up ? [ax, y, az, bx, y, bz, cx, y, cz] : [ax, y, az, cx, y, cz, bx, y, bz]))
}

/** A slab: its top up at `top`, its underside down at `bottom`. */
const slab = (key: string, x0: number, z0: number, x1: number, z1: number, bottom: number, top: number): FitPart => ({
  key,
  triangles: [...rect(x0, z0, x1, z1, top, true), ...rect(x0, z0, x1, z1, bottom, false)],
})

/** A wall along x from 0 to 4 on z = 0, 20 cm thick, from 0 up to 3 (its left face, of a→b, is at z = -0.1). */
const wall: FitWall = { id: 'w', points: [{ x: 0, z: 0 }, { x: 4, z: 0 }], left: 0.1, right: 0.1, bottom: 0, top: 3 }

describe('the fit check', () => {
  it('finds nothing where a slab covers the whole top of the wall it rests on', () => {
    const report = fitCheck([slab('floor:f', -1, -0.102, 5, 3, 3, 3.2)], [wall])
    expect(report.ledges).toEqual([])
    expect(report.nearMisses).toEqual([])
  })

  it('finds no ledge where a window runs up out of the wall top, only beside it (v44 D4)', () => {
    const floor = slab('floor:f', -1, 0, 5, 3, 3, 3.2)
    expect(fitCheck([floor], [{ ...wall, open: [[0, 4]] }]).ledges).toEqual([])
    // A window over the middle metre: the ledge stops a thickness short of it on each side, in two runs.
    const split = fitCheck([floor], [{ ...wall, open: [[1.5, 2.5]] }]).ledges
    expect(split.map((l) => [l.from, l.to].map((x) => Math.round(x * 10) / 10))).toEqual([[0.2, 1.3], [2.7, 3.8]])
  })

  it('finds a ledge where a floor stops on the wall line, half the wall short', () => {
    const report = fitCheck([slab('floor:f', -1, 0, 5, 3, 3, 3.2)], [wall])
    expect(report.ledges).toHaveLength(1)
    const [ledge] = report.ledges
    expect(ledge.wall).toBe('w')
    expect(ledge.side).toBe('left')
    expect(ledge.bare).toBeCloseTo(0.1, 2)
    expect(ledge.parts).toEqual(['floor:f'])
    // Along the wall, its ends left out (one thickness each).
    expect(ledge.from).toBeCloseTo(0.2, 6)
    expect(ledge.to).toBeGreaterThan(3.7)
  })

  it('finds a bare free end where a floor stops at the wall\'s point, and none where it reaches the end\'s face (v42 F6)', () => {
    const free: FitWall = { ...wall, ends: [0.1, 0] }
    const short = fitCheck([slab('floor:f', 0, -0.102, 4, 3, 3, 3.2)], [free])
    expect(short.ledges.map((l) => [l.side, l.from, l.to])).toEqual([['end', -0.1, 0]])
    expect(short.ledges[0].bare).toBeCloseTo(0.2, 2)
    expect(fitCheck([slab('floor:f', -0.102, -0.102, 4, 3, 3, 3.2)], [free]).ledges).toEqual([])
    // Nothing resting at the end: a wall end with nothing on it is no ledge.
    expect(fitCheck([slab('floor:f', 1, -0.102, 4, 3, 3, 3.2)], [free]).ledges).toEqual([])
  })

  it('measures a wall\'s ends from its drawn top: square past the point at a free end, none at a mitre', () => {
    // The wall's top from x = -0.1 (a free end, square) to x = 4.1 on its left face but 3.9 on its right (a mitre).
    const top = (x0: number, x1: number, z0: number, z1: number) => rect(x0, z0, x1, z1, 3, true)
    const drawn = [...top(-0.1, 3.9, -0.1, 0.1), ...[3.9, 3, -0.1, 4.1, 3, -0.1, 3.9, 3, 0.1]]
    const [a, b] = drawnEnds(wall, drawn)
    expect(a).toBeCloseTo(0.1, 6)
    expect(b).toBe(0)
    // As fitCheck reads it from the wall's part when the wall gives none.
    const short = fitCheck([slab('floor:f', 0, -0.102, 4, 3, 3, 3.2), { key: 'wall:w', triangles: drawn }], [wall])
    expect(short.ledges.map((l) => [l.side, l.from])).toEqual([['end', -0.1]])
  })

  it('finds a near miss where a floor ends 2.5 cm past the face, and none for a roof doing the same', () => {
    const floor = fitCheck([slab('floor:f', -1, -0.125, 5, 3, 3, 3.2)], [wall])
    expect(floor.ledges).toEqual([])
    expect(floor.nearMisses).toHaveLength(1)
    expect(floor.nearMisses[0].past).toBeCloseTo(0.026, 2)
    expect(floor.nearMisses[0].side).toBe('left')
    const roof = fitCheck([slab('roof:r', -1, -0.125, 5, 3, 3, 3.2)], [wall])
    expect(roof.nearMisses).toEqual([])
  })

  it('takes a few millimetres past the face as flush, and a balcony carrying on far past it as no miss', () => {
    expect(fitCheck([slab('floor:f', -1, -0.104, 5, 3, 3, 3.2)], [wall]).nearMisses).toEqual([])
    expect(fitCheck([slab('floor:f', -1, -2, 5, 3, 3, 3.2)], [wall]).nearMisses).toEqual([])
  })

  it('reads nothing on a wall that nothing rests on', () => {
    expect(fitCheck([slab('floor:f', -1, 0, 5, 3, 3.5, 3.7)], [wall]).ledges).toEqual([])
  })

  it('finds two undersides in one plane, but not where a wall hides them', () => {
    const a = slab('floor:a', 0, 1, 2, 2, 3, 3.208)
    const b = slab('room:l1:r:slab', 1.9, 1, 4, 2, 3, 3.21)
    const report = fitCheck([a, b], [wall])
    const down = report.sharedPlanes.filter((s) => s.facing === 'down')
    expect(down).toHaveLength(1)
    expect(down[0].area).toBeCloseTo(0.1, 4)
    expect(down[0].width).toBeCloseTo(0.1 / 1.1, 2)
    // The tops are 2 mm apart: one plane too.
    expect(report.sharedPlanes.filter((s) => s.facing === 'up')).toHaveLength(1)
    // The same overlap of undersides on a wall's top is hidden by the wall; their tops above it are not.
    const hidden = fitCheck([slab('floor:a', 0, -0.05, 2, 0.05, 3, 3.208), slab('floor:b', 1.9, -0.05, 4, 0.05, 3, 3.208)], [wall])
    expect(hidden.sharedPlanes.map((s) => s.facing)).toEqual(['up'])
  })

  it('does not count a ceiling 4 mm under a slab as one plane with it, nor as resting on a wall', () => {
    const ceiling: FitPart = { key: 'room:g:r:ceiling', triangles: rect(0, 1, 2, 2, 2.996, false) }
    expect(fitCheck([ceiling, slab('room:l1:r:slab', 0, 1, 2, 2, 3, 3.21)], []).sharedPlanes).toEqual([])
    const under: FitPart = { key: 'room:g:r:ceiling', triangles: rect(-1, 0, 5, 3, 2.996, false) }
    expect(fitCheck([under], [wall]).ledges).toEqual([])
  })

  it('takes two undersides in one plane as hidden where a ceiling hangs just under them', () => {
    const a = slab('room:l1:a:', 0, 1, 2, 2, 3, 3.21)
    const b = slab('roof:b', 1.9, 1, 4, 2, 3, 3.5)
    expect(fitCheck([a, b], []).sharedPlanes.filter((s) => s.facing === 'down')).toHaveLength(1)
    const ceiling: FitPart = { key: 'room:g:r:ceiling', triangles: rect(0, 1, 4, 2, 2.996, false) }
    expect(fitCheck([a, b, ceiling], []).sharedPlanes.filter((s) => s.facing === 'down')).toEqual([])
  })

  it('finds a sliver between two tops at one height, and none where a wall stands in it', () => {
    const a: FitPart = { key: 'roof:a', triangles: rect(0, 1, 2, 2, 3.2, true) }
    const b: FitPart = { key: 'roof:b', triangles: rect(2.05, 1, 4, 2, 3.2, true) }
    const report = fitCheck([a, b], [])
    const gap = report.gaps.find((g) => g.a === 'roof:a')
    expect(gap?.b).toBe('roof:b')
    expect(gap?.min).toBeCloseTo(0.05, 2)
    expect(gap?.length).toBeCloseTo(1, 1)
    const between: FitWall = { id: 'w2', points: [{ x: 2.025, z: 0 }, { x: 2.025, z: 3 }], left: 0.01, right: 0.01, bottom: 0, top: 4 }
    expect(fitCheck([a, b], [between]).gaps).toEqual([])
    // Two walls overlapping there (a junction's footprints) hide it as well as one: they do not cancel out.
    const across: FitWall = { id: 'w3', points: [{ x: 1.5, z: 1.5 }, { x: 2.5, z: 1.5 }], left: 1, right: 1, bottom: 0, top: 4 }
    expect(fitCheck([a, b], [between, across]).gaps).toEqual([])
  })
})

describe('railings (v42 R1)', () => {
  // Walls of the ground, 15 cm thick, up to 3; the railing stands on the floor above at 3.2.
  const south: FitWall = { id: 's', points: [{ x: 0, z: 0 }, { x: 4, z: 0 }], left: 0.075, right: 0.075, bottom: 0, top: 3 }
  const east: FitWall = { id: 'e', points: [{ x: 4, z: 0 }, { x: 4, z: 3 }], left: 0.075, right: 0.075, bottom: 0, top: 3 }
  const boxes = (...b: [number, number, number, number][]): FitPart => ({
    key: 'railing:r',
    triangles: b.flatMap(([x0, z0, x1, z1]) => slab('', x0, z0, x1, z1, 3.2, 4.2).triangles as number[]),
  })
  const along = { id: 'r', nodes: [{ x: 0, z: 0 }, { x: 4, z: 0 }] }

  it('finds nothing where the body takes the wall’s thickness and line', () => {
    expect(railingMisfits(along, boxes([0, -0.075, 4, 0.075]), [south])).toEqual([])
  })

  it('reports a body off the wall’s line: short on one side, proud on the other', () => {
    const found = railingMisfits(along, boxes([0, -0.05, 4, 0.1]), [south])
    expect(found.map((f) => [f.kind, f.side, +f.by.toFixed(3)]).sort()).toEqual([
      ['proud', 'right', 0.025],
      ['short', 'left', 0.025],
    ])
    expect(found[0].from).toBeCloseTo(0.025, 9)
    expect(found[0].to).toBeCloseTo(3.975, 9)
  })

  it('reports the square notch at a corner cut flat at its point, and none once mitred', () => {
    const corner = { id: 'r', nodes: [{ x: 0, z: 0 }, { x: 4, z: 0 }, { x: 4, z: 3 }] }
    const flat = railingMisfits(corner, boxes([0, -0.075, 4, 0.075], [3.925, 0, 4.075, 3]), [south, east])
    expect(flat.map((f) => [f.kind, +f.by.toFixed(3), f.at])).toEqual([['notch', 0.075, { x: 4.075, z: -0.075 }]])
    // Mitred: the two boxes run on to the outer corner.
    expect(railingMisfits(corner, boxes([0, -0.075, 4.075, 0.075], [3.925, -0.075, 4.075, 3]), [south, east])).toEqual([])
  })

  it('reports an end that stops short of the face of a wall it meets on its own level', () => {
    const house: FitWall = { id: 'h', points: [{ x: 0, z: 0 }, { x: 0, z: 3 }], left: 0.075, right: 0.075, bottom: 3.2, top: 6 }
    const toWall = { id: 'r', nodes: [{ x: 2, z: 1 }, { x: 0, z: 1 }] }
    const short = railingMisfits(toWall, boxes([0.2, 0.925, 2, 1.075]), [house])
    expect(short.map((f) => [f.kind, f.wall, +f.by.toFixed(3)])).toEqual([['gap', 'h', 0.125]])
    expect(railingMisfits(toWall, boxes([0.075, 0.925, 2, 1.075]), [house])).toEqual([])
  })

  it('reports a body standing past the slab’s edge where no wall is below', () => {
    // A floor at 3.2 from x 0 to 4.002 (2 mm proud), the railing centred on its edge at x = 4.
    const floor = slab('floor:f', 0, 0, 4.002, 3, 3, 3.2)
    const edge = { id: 'r', nodes: [{ x: 4, z: 0 }, { x: 4, z: 3 }] }
    const centred = railingMisfits(edge, boxes([3.925, 0, 4.075, 3]), [], [floor])
    expect(centred.map((f) => [f.kind, +f.by.toFixed(3)])).toEqual([['proud', 0.073]])
    expect(railingMisfits(edge, boxes([3.852, 0, 4.002, 3]), [], [floor])).toEqual([])
  })

  it('reads a run with its points off the wall’s line, within half the wall, as over that wall', () => {
    const off = { id: 'r', nodes: [{ x: 0, z: 0.05 }, { x: 4, z: 0.05 }] }
    const found = railingMisfits(off, boxes([0, -0.025, 4, 0.125]), [south])
    expect(found.map((f) => [f.kind, f.side, +f.by.toFixed(3)]).sort()).toEqual([
      ['proud', 'right', 0.05],
      ['short', 'left', 0.05],
    ])
  })

  it('leaves a railing standing free alone, and reads only the solid railings given', () => {
    const free = { id: 'r', nodes: [{ x: 0, z: 2 }, { x: 4, z: 2 }] }
    expect(railingMisfits(free, boxes([0, 1.9, 4, 2.1]), [south])).toEqual([])
    expect(fitCheck([boxes([0, -0.05, 4, 0.1])], [south]).railings).toEqual([])
    expect(fitCheck([boxes([0, -0.05, 4, 0.1])], [south], [along]).railings).toHaveLength(2)
  })
})

describe('shared planes resting on a third part (v42 R1)', () => {
  it('leaves out two undersides in one plane that rest on a third part’s top there', () => {
    // A pad's underside and a railing's feet, both facing down at 3.2, on a slab whose top is at 3.2.
    const pad = slab('floor:pad', 0, 0, 2, 2, 3.2, 3.22)
    const feet = slab('railing:r', 0, 0, 2, 0.05, 3.2, 4.2)
    const under = slab('room:l1:a:slab', -1, -1, 3, 3, 3, 3.2)
    expect(fitCheck([pad, feet, under], []).sharedPlanes).toEqual([])
    // On the pad's own slab (one part: its underside and its slab's top in one plane), the same.
    const own: FitPart = { key: 'floor:pad', triangles: [...(pad.triangles as number[]), ...(slab('', 0, 0, 2, 2, 3, 3.2).triangles as number[])] }
    expect(fitCheck([own, feet], []).sharedPlanes).toEqual([])
    // With nothing under them, the two undersides do share a plane.
    expect(fitCheck([pad, feet], []).sharedPlanes.map((p) => [p.a, p.b, p.facing])).toEqual([['floor:pad', 'railing:r', 'down']])
  })
})
