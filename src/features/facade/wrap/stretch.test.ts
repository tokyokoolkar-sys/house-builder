// v38 (SPEC v38 rules 13 and 14): where each face of a wrap runs, and its place in the wrap's metres.
import { describe, expect, it } from 'vitest'
import { WALL_THICKNESS } from '../../../core/constants'
import type { HouseDoc, Side } from '../../../core/types'
import { tangentAt } from '../../walls/arc'
import { docWith, type Ends } from '../../walls/testDocs'
import { wrapChain, type WrapChain } from './chain'
import { atsAlong, stretchPoint, wrapStretches, type WrapStretch } from './stretch'

const GAP = 0.05
/** the face line's distance out from the centre line: half the wall and the gap */
const D = WALL_THICKNESS / 2 + GAP

const chainFrom = (doc: HouseDoc, wallId: string, side: Side): WrapChain => wrapChain(doc, { wallId, side }, () => true)
const ends = (stretches: readonly WrapStretch[]) => stretches.map(({ s0, s1 }) => [s0, s1])
const close = (actual: number[][], expected: number[][]) => {
  expect(actual.length).toBe(expected.length)
  actual.forEach((pair, i) => pair.forEach((v, j) => expect(v, `${i}.${j}`).toBeCloseTo(expected[i][j], 9)))
}
/** Each joint's point found from the face before it and the face after it. */
function joints(stretches: readonly WrapStretch[], closed: boolean) {
  const out: { before: { x: number; z: number }; after: { x: number; z: number } }[] = []
  for (let k = 0; k < stretches.length - (closed ? 0 : 1); k++) {
    const [p, q] = [stretches[k], stretches[(k + 1) % stretches.length]]
    out.push({ before: stretchPoint(p, p.s1), after: stretchPoint(q, q.s0) })
  }
  return out
}
const expectSameJoints = (stretches: readonly WrapStretch[], closed: boolean) => {
  for (const { before, after } of joints(stretches, closed)) {
    expect(before.x).toBeCloseTo(after.x, 9)
    expect(before.z).toBeCloseTo(after.z, 9)
  }
}

const L: Record<string, Ends> = { w: [0, 0, 4, 0], v: [4, 0, 4, 3] }
const BOX: Record<string, Ends> = { w1: [0, 0, 4, 0], w2: [4, 0, 4, 4], w3: [4, 4, 0, 4], w4: [0, 4, 0, 0] }

describe('wrapStretches (SPEC v38 rule 14)', () => {
  it('round an L the outside faces run on to where their lines meet, the inside ones stop there', () => {
    const doc = docWith(L)
    // Walking w then v the corner turns right, so the left faces are the outside.
    const outside = wrapStretches(doc, chainFrom(doc, 'w', 'left'), GAP)
    close(ends(outside), [[0, 4 + D], [-D, 3]])
    expectSameJoints(outside, false)
    const inside = wrapStretches(doc, chainFrom(doc, 'w', 'right'), GAP)
    close(ends(inside), [[0, 4 - D], [D, 3]])
    expectSameJoints(inside, false)
  })

  it('a face the wrap runs back along is measured on the wall drawn the other way', () => {
    const doc = docWith({ w: [0, 0, 4, 0], v: [4, 3, 4, 0] })
    const stretches = wrapStretches(doc, chainFrom(doc, 'w', 'left'), GAP)
    expect(stretches[1].face).toEqual({ wallId: 'v', side: 'right', back: true })
    expect(stretches[1].wall.a).toEqual({ x: 4, z: 0 })
    expect(stretches[1].side).toBe('left')
    close(ends(stretches), [[0, 4 + D], [-D, 3]])
    expectSameJoints(stretches, false)
  })

  it('a straight run, split, joins at the node; so does a thickness step', () => {
    const doc = docWith({ w: [0, 0, 2, 0], x: [2, 0, 4, 0] })
    close(ends(wrapStretches(doc, chainFrom(doc, 'w', 'left'), GAP)), [[0, 2], [0, 2]])
    doc.walls.x.thickness = 0.3
    close(ends(wrapStretches(doc, chainFrom(doc, 'w', 'left'), GAP)), [[0, 2], [0, 2]])
    // A near-straight joint too: its lines would meet far off.
    const bent = docWith({ w: [0, 0, 4, 0], x: [4, 0, 8, 0.1] })
    bent.walls.x.thickness = 0.3
    close(ends(wrapStretches(bent, chainFrom(bent, 'w', 'left'), GAP)), [[0, 4], [0, Math.hypot(4, 0.1)]])
  })

  it('a box’s outside wraps all round, each joint where the lines meet', () => {
    const doc = docWith(BOX)
    const chain = chainFrom(doc, 'w1', 'left')
    expect(chain.closed).toBe(true)
    const stretches = wrapStretches(doc, chain, GAP)
    close(ends(stretches), Array.from({ length: 4 }, () => [-D, 4 + D]))
    expectSameJoints(stretches, true)
  })

  it('two arcs whose tangents turn under 5° at the node join there', () => {
    // Bows of 0.8 on 4 m chords each turn about 43.6°, so square chords leave the tangents some 2.8° apart.
    const doc = docWith({ p: [0, 0, 4, 0], q: [4, 0, 4, 4] })
    const sweep = 4 * Math.atan(0.4)
    doc.walls.p.bulge = 0.8
    doc.walls.q.bulge = 0.8
    const turn = Math.abs(Math.PI / 2 - sweep)
    expect(turn).toBeLessThan((5 * Math.PI) / 180)
    const stretches = wrapStretches(doc, chainFrom(doc, 'p', 'left'), GAP)
    expect(stretches[1].s0).toBe(0)
  })

  it('a straight wall and an arc tangent to it join at the node', () => {
    const doc = docWith({ s: [0, 0, 4, 0], c: [4, 0, 8, 4] })
    const h = 4 * (1 - Math.SQRT1_2)
    doc.walls.c.bulge = [h, -h].find((bulge) => tangentAt({ a: doc.walls.c.a, b: doc.walls.c.b, bulge }, 0).x > 0.999)!
    const stretches = wrapStretches(doc, chainFrom(doc, 's', 'left'), GAP)
    expect(stretches[0].s1).toBeCloseTo(4, 9)
    expect(stretches[1].s0).toBeCloseTo(0, 9)
    expectSameJoints(stretches, false)
  })

  it('a straight wall meeting an arc at an angle, and two arcs, meet where their lines cross', () => {
    for (const [first, second] of [
      [0, 1],
      [0, -1],
      [0.8, -0.8],
      [-0.8, 0.8],
      [0.8, -1.2],
    ]) {
      const doc = docWith({ p: [0, 0, 4, 0], q: [4, 0, 4, 4] })
      doc.walls.p.bulge = first
      doc.walls.q.bulge = second
      for (const side of ['left', 'right'] as const) {
        const stretches = wrapStretches(doc, chainFrom(doc, 'p', side), GAP)
        const label = `${first} ${second} ${side}`
        // Off the node's own points: the lines were met.
        expect(Math.abs(stretches[1].s0), label).toBeGreaterThan(0.01)
        expectSameJoints(stretches, false)
        for (const s of stretches) expect(s.s1, label).toBeGreaterThan(s.s0)
      }
    }
  })

  it('a stretch that would end before it starts is left empty', () => {
    // A 0.1 m wall between two inside corners of 0.3 m walls.
    const doc = docWith({ a: [0, 2, 0, 0], b: [0, 0, 0.1, 0], c: [0.1, 0, 0.1, 2] })
    for (const id of ['a', 'b', 'c']) doc.walls[id].thickness = 0.3
    const chain = chainFrom(doc, 'a', 'right')
    const inside = wrapStretches(doc, chain, GAP)
    // The walk turns to its right at each corner, so the right faces are the inside.
    expect(inside[1].s1).toBeCloseTo(inside[1].s0, 9)
  })

  it('a wall missing from the doc, or a chain of none, gives none', () => {
    expect(wrapStretches(docWith({}), { faces: [], closed: false }, GAP)).toEqual([])
  })
})

describe('atsAlong (SPEC v38 rules 12 and 19)', () => {
  it('each face’s at follows on from the one before, so wrap metres run on through each joint', () => {
    const doc = docWith(L)
    const stretches = wrapStretches(doc, chainFrom(doc, 'w', 'left'), GAP)
    const ats = atsAlong(stretches, 0)
    expect(ats[0]).toBe(0)
    expect(ats[1]).toBeCloseTo(4 + 2 * D, 9)
    // The joint has one wrap metre from either side.
    expect(ats[0] + stretches[0].s1).toBeCloseTo(ats[1] + stretches[1].s0, 9)
    expect(atsAlong(stretches, -2)[1]).toBeCloseTo(2 + 2 * D, 9)
  })
})

describe('an empty stretch (C2 review)', () => {
  it('the faces either side of a wall shorter than its corners meet each other: one wrap metre, one place', () => {
    // A ring with a 2.8 cm chamfer at one corner; its inside (right) faces.
    const doc = docWith({ p1: [0, 0, 4, 0], p2: [4, 0, 4.02, 0.02], p3: [4.02, 0.02, 4.02, 4], p4: [4.02, 4, 0, 4], p5: [0, 4, 0, 0] })
    const chain = chainFrom(doc, 'p1', 'right')
    expect(chain.closed).toBe(true)
    const stretches = wrapStretches(doc, chain, GAP)
    const [p1, p2, p3] = stretches
    expect(p2.s1).toBe(p2.s0)
    const ats = atsAlong(stretches, 0)
    expect(ats[0] + p1.s1).toBeCloseTo(ats[2] + p3.s0, 9)
    const [end, start] = [stretchPoint(p1, p1.s1), stretchPoint(p3, p3.s0)]
    expect(Math.hypot(end.x - start.x, end.z - start.z)).toBeLessThan(1e-9)
    // The corner where the two inside lines meet.
    expect(end.x).toBeCloseTo(4.02 - D, 9)
    expect(end.z).toBeCloseTo(D, 9)
  })
})
