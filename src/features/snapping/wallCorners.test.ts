// v56 (SPEC v56 rule 7): near a corner two walls make, a point lands on the corner of their faces as drawn, or where the walls meet.
import { describe, expect, it } from 'vitest'
import type { HouseDoc, Vec2 } from '../../core/types'
import { snapInHouse } from '../roofs/draft'
import { docWith } from '../walls/testDocs'
import { pickSnap, resolveSnap, snapTargets } from './objectSnap'

const p = (x: number, z: number): Vec2 => ({ x, z })
const near = (a: Vec2, b: Vec2, by = 1e-6) => Math.hypot(a.x - b.x, a.z - b.z) <= by
/** a straight wall and one at 45° to it, 0.15 m thick, meeting at the lot's middle */
const slant = () => docWith({ up: [0, 6, 0, 0], off: [-4, -4, 0, 0] })
const HALF = 0.075
/** where the slanting wall's faces cross the upright one's */
const DEEP = HALF * (Math.SQRT2 - 1)
const SLANT = [p(0, 0), p(HALF, -DEEP), p(-HALF, DEEP)]

/** Every hit of a sweep round the corner that is no slide along one line, at every reach a camera gives. */
function crossings(doc: HouseDoc, levelId: string, within = 0.4, step = 0.02) {
  const targets = snapTargets(doc, levelId)
  const found: { from: Vec2; radius: number; at: Vec2 }[] = []
  for (const radius of [0.05, 0.1, 0.15, 0.2, 0.25, 0.3, 0.4])
    for (let x = -within; x <= within; x += step)
      for (let z = -within; z <= within; z += step) {
        if (Math.hypot(x, z) > within) continue
        const hit = pickSnap(p(x, z), targets, radius)
        if (hit && !hit.free) found.push({ from: p(x, z), radius, at: hit.at })
      }
  return found
}
const elsewhere = (found: ReturnType<typeof crossings>, allowed: readonly Vec2[]) => found.filter(({ at }) => !allowed.some((one) => near(at, one)))

describe('SPEC v56 rule 7: a corner two walls make', () => {
  it('no point near it lands where a face crosses a guide', () => {
    const found = crossings(slant(), 'ground')
    expect(found.length).toBeGreaterThan(500)
    expect(elsewhere(found, SLANT)).toEqual([])
  })

  it("the faces' corner is offered while the walls' lines are in reach too", () => {
    const targets = snapTargets(slant(), 'ground')
    for (const corner of SLANT) {
      for (const radius of [0.05, 0.1, 0.2, 0.4]) {
        const hit = pickSnap(p(corner.x * 1.1, corner.z * 1.1), targets, radius)
        expect(near(hit!.at, corner), JSON.stringify([corner, radius, hit!.at])).toBe(true)
      }
    }
    expect(pickSnap(p(HALF, -DEEP), targets, 0.2)?.mark).toBe('corner')
  })

  it('no face is caught past the corner it is built to, however the grid falls', () => {
    const targets = snapTargets(slant(), 'ground')
    // Along the inner face of the upright wall: the grid takes the point back towards the corner, and the face ends there.
    const { at } = resolveSnap(p(-HALF - 0.002, 0.1), targets, 0.05, () => p(0, 0), true)
    expect(near(at, SLANT[2])).toBe(true)
    for (const target of targets) if (target.kind === 'line' && target.mark === 'face') for (const end of [target.a, target.b]) if (Math.hypot(end.x, end.z) < 1) expect(SLANT.some((one) => near(one, end))).toBe(true)
  })

  it('at every angle and of walls of any thickness', () => {
    for (let turn = 20; turn < 180; turn += 10)
      for (const [thick, thin] of [[0.15, 0.15], [0.3, 0.1]]) {
        const a = (turn * Math.PI) / 180
        const doc = docWith({ one: [0, 0, 5, 0], two: [0, 0, 5 * Math.cos(a), 5 * Math.sin(a)] })
        doc.walls.one.thickness = thick
        doc.walls.two.thickness = thin
        const made = snapTargets(doc, 'ground').flatMap((t) => (t.kind === 'point' && t.mark === 'corner' ? [t.at] : []))
        // Two, or three where a sharp corner's outer point is cut flat.
        expect(made.length, `${turn}° ${thick}/${thin}`).toBeGreaterThanOrEqual(2)
        expect(elsewhere(crossings(doc, 'ground', 0.4, 0.05), [p(0, 0), ...made]), `${turn}° ${thick}/${thin}`).toEqual([])
      }
  })

  it('a square corner, of a thick wall and one off its line', () => {
    const doc = docWith({ a: [0, 0, 4, 0], b: [0, 0, 0, 4] })
    doc.walls.a.thickness = 0.3
    doc.walls.b.offset = 0.05
    // a: faces at z = ±0.15. b runs a→b along +z: its left is +x, so its faces are at x = 0.125 and x = -0.025.
    expect(elsewhere(crossings(doc, 'ground'), [p(0, 0), p(0.125, 0.15), p(-0.025, -0.15)])).toEqual([])
    expect(near(pickSnap(p(0.14, 0.17), snapTargets(doc, 'ground'), 0.1)!.at, p(0.125, 0.15))).toBe(true)
  })

  it('a T: the two corners at the foot of the wall that stops there, and no more of the face behind it', () => {
    const doc = docWith({ l: [-4, 0, 0, 0], r: [0, 0, 4, 0], stem: [0, 0, 0, 4] })
    const corners = [p(0, 0), p(HALF, HALF), p(-HALF, HALF)]
    expect(elsewhere(crossings(doc, 'ground'), corners)).toEqual([])
    const { at } = resolveSnap(p(-0.2, HALF + 0.002), snapTargets(doc, 'ground'), 0.05, () => p(0, 0), true)
    expect(near(at, p(-HALF, HALF))).toBe(true)
  })

  it('two walls in one line make no corner', () => {
    const doc = docWith({ l: [-4, 0, 0, 0], r: [0, 0, 4, 0] })
    expect(snapTargets(doc, 'ground').filter((t) => t.mark === 'corner')).toEqual([])
  })

  it('upstairs, the corner of the walls below as well, and nothing beside it', () => {
    const doc = slant()
    doc.levels.push({ id: 'up', height: 2.7 })
    expect(elsewhere(crossings(doc, 'up'), SLANT)).toEqual([])
    // The same walls on both storeys.
    for (const id of ['up', 'off']) doc.walls[`${id}2`] = { ...structuredClone(doc.walls[id]), id: `${id}2`, levelId: 'up' }
    expect(elsewhere(crossings(doc, 'up'), SLANT)).toEqual([])
  })

  it('a curved wall at a straight one: the corner as drawn', () => {
    const doc = docWith({ s: [0, 0, 4, 0], c: [0, 0, 0, 3] })
    doc.walls.c.bulge = 0.4
    const corners = snapTargets(doc, 'ground').flatMap((t) => (t.kind === 'point' && t.mark === 'corner' ? [t.at] : []))
    expect(corners).toHaveLength(2)
    expect(elsewhere(crossings(doc, 'ground'), [p(0, 0), ...corners])).toEqual([])
  })

  it('a wall being moved offers no corner of its own', () => {
    const targets = snapTargets(slant(), 'ground', { exclude: new Set(['off']) })
    expect(targets.filter((t) => t.mark === 'corner')).toEqual([])
  })

  it('a roof point takes the outer corner from outside, and never the inner one', () => {
    const doc = docWith({ n: [0, 0, 4, 0], e: [4, 0, 4, 4], s: [4, 4, 0, 4], w: [0, 4, 0, 0] })
    const at = (x: number, z: number) => snapInHouse(p(x, z), doc, 'ground', { radius: 0.1, y: 2.7 })
    expect(near(at(-0.1, -0.11), p(-HALF, -HALF))).toBe(true)
    expect(near(at(0.09, 0.08), p(HALF, HALF))).toBe(false)
  })
})
