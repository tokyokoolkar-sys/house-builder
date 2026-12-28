// v56 (SPEC v56 rule 7): near a corner two walls make, a point lands on the corner of their faces as drawn, or where the walls meet.
import { describe, expect, it } from 'vitest'
import type { HouseDoc, Vec2 } from '../../core/types'
import { snapInHouse } from '../roofs/draft'
import { wallPrisms } from '../walls/footprint'
import { wallJoins } from '../walls/joins'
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
    // The same walls on both storeys, in a house of its own: what is known of one is kept by the house.
    const both = structuredClone(doc)
    for (const id of ['up', 'off']) both.walls[`${id}2`] = { ...structuredClone(doc.walls[id]), id: `${id}2`, levelId: 'up' }
    expect(elsewhere(crossings(both, 'up'), SLANT)).toEqual([])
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

  /**
   * The walls' bodies as they are drawn, seen from above. A point is a corner of them put together when what lies in them of a small
   * circle round it is neither nothing, nor all, nor one half: worked out without a word of wallCorners.ts.
   */
  function bodiesOf(doc: HouseDoc) {
    const walls = Object.values(doc.walls)
    const joins = wallJoins(walls)
    const bodies = walls.flatMap((wall) => wallPrisms(wall, [], 1, joins.get(wall.id)!)).map(({ corners }) =>
      corners.flatMap((a, i) => {
        const b = corners[(i + 1) % corners.length]
        const length = Math.hypot(b.x - a.x, b.z - a.z)
        return length < 1e-6 ? [] : [{ a, b, length, x: (b.x - a.x) / length, z: (b.z - a.z) / length }]
      }),
    )
    const inside = (x: number, z: number) => bodies.some((edges) => edges.every((e) => e.x * (z - e.a.z) - e.z * (x - e.a.x) >= -1e-7))
    const covers = ({ x, z }: Vec2, radius: number, of: number) => (i: number) => inside(x + radius * Math.cos((2 * Math.PI * i) / of), z + radius * Math.sin((2 * Math.PI * i) / of))
    const round = (q: Vec2, radius: number, of: number) => Array.from({ length: of }, (_, i) => covers(q, radius, of)(i))
    /** Part of the outline passes the point: something of a small circle round it is bare. Looked for coarsely first, and no further than it is found. */
    const onOutline = (q: Vec2) =>
      [48, 720].some((of) => {
        const covered = covers(q, 3e-3, of)
        for (let i = 0; i < of; i++) if (!covered(i)) return true
        return false
      })
    return { bodies, round, onOutline }
  }

  /** The corners of it that show. */
  function corners(doc: HouseDoc) {
    const { bodies, round } = bodiesOf(doc)
    /** `bend`: degrees off straight on; with three or less, or on something that sticks out less than three millimetres, nobody sees it: it may be offered or not */
    const found: (Vec2 & { bend: number })[] = []
    const edges = bodies.flat()
    const on = (q: Vec2, e: (typeof edges)[number]) => {
      const along = (q.x - e.a.x) * e.x + (q.z - e.a.z) * e.z
      return along > -1e-4 && along < e.length + 1e-4
    }
    edges.forEach((m, i) => {
      for (const n of edges.slice(i + 1)) {
        const by = m.x * n.z - m.z * n.x
        if (Math.abs(by) < 1e-3) continue
        const t = ((n.a.x - m.a.x) * n.z - (n.a.z - m.a.z) * n.x) / by
        const q = p(m.a.x + m.x * t, m.a.z + m.z * t)
        if (Math.hypot(q.x, q.z) > 5 || !on(q, m) || !on(q, n) || found.some((one) => near(one, q, 1e-4))) continue
        // A circle as small as a hair as well: another wall's edge may pass a millimetre from a corner that lies inside it.
        const bend = Math.min(...[1e-3, 1e-4].map((radius) => {
          const circle = round(q, radius, 720)
          const turns = circle.filter((one, at) => one !== circle.at(at - 1)).length
          const covered = circle.filter(Boolean).length / 2
          // Of a slit narrower than ten degrees the foot need not be offered, but may be.
          return turns > 2 ? 180 : turns === 2 ? (covered > 350 ? 1 : Math.abs(covered - 180)) : 0
        }))
        if (bend) found.push({ ...q, bend })
      }
    })
    const nubs = new Set(found.filter((one) => found.some((other) => other !== one && near(one, other, 3e-3)) || Math.abs(round(one, 3e-3, 720).filter(Boolean).length / 2 - 180) < 5))
    return found.map((one) => (nubs.has(one) ? { ...one, bend: Math.min(one.bend, 3) } : one))
  }
  /** Walls from the middle, each at its angle and as thick as it says. */
  const star = (walls: readonly [degrees: number, thickness: number][]) => {
    const doc = docWith(Object.fromEntries(walls.map(([degrees], i) => [`w${i}`, [0, 0, 6 * Math.cos((degrees * Math.PI) / 180), 6 * Math.sin((degrees * Math.PI) / 180)]])))
    walls.forEach(([, thickness], i) => (doc.walls[`w${i}`].thickness = thickness))
    return doc
  }
  const THICK = [0.1, 0.15, 0.3]
  const stars: [number, number][][] = []
  for (let second = 45; second < 360; second += 45)
    for (let third = second + 45; third < 360; third += 45)
      for (const a of THICK) for (const b of THICK) for (const c of THICK) stars.push([[0, a], [second, b], [third, c]])
  // Any angles, walls of any thickness, two to four of them; the same ones on every run.
  let seed = 56
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  for (let i = 0; i < 200; i++) {
    const walls: [number, number][] = []
    for (let tries = 0; walls.length < 2 + (i % 3) && tries < 50; tries++) {
      const degrees = Math.floor(random() * 360)
      if (walls.every(([other]) => Math.abs(((degrees - other + 540) % 360) - 180) >= 20)) walls.push([degrees, 0.05 + 0.05 * Math.floor(random() * 12)])
    }
    stars.push(walls)
  }

  it('every corner that shows is offered, and none that does not, at any angles and thicknesses', () => {
    const wrong: string[] = []
    for (const walls of stars) {
      const doc = star(walls)
      const offered = snapTargets(doc, 'ground').flatMap((t) => (t.kind === 'point' && t.mark === 'corner' ? [t.at] : []))
      const shown = corners(doc)
      const missing = shown.filter((one) => one.bend > 3 && !offered.some((other) => near(one, other, 3.1e-3)))
      const extra = offered.filter((one) => !shown.some((other) => near(one, other, 3.1e-3)))
      if (missing.length || extra.length) wrong.push(JSON.stringify({ walls, missing, extra }))
    }
    expect(wrong.length, wrong.slice(0, 5).join('\n')).toBe(0)
  })

  it('no face is offered past where it shows', () => {
    const wrong: string[] = []
    for (const walls of stars) {
      const doc = star(walls)
      const { onOutline } = bodiesOf(doc)
      for (const target of snapTargets(doc, 'ground')) {
        if (target.kind !== 'line' || target.mark !== 'face') continue
        const length = Math.hypot(target.b.x - target.a.x, target.b.z - target.a.z)
        // Every wall begins in the middle: the first metre and a half of its faces, by the centimetre and a half.
        for (let i = 0; i <= 100; i++) {
          const t = (i * 0.015) / length
          const q = p(target.a.x + (target.b.x - target.a.x) * t, target.a.z + (target.b.z - target.a.z) * t)
          if (!onOutline(q)) wrong.push(JSON.stringify({ walls, wall: target.owner, q }))
        }
      }
    }
    expect(wrong.length, wrong.slice(0, 5).join('\n')).toBe(0)
  })

  it('lands on a corner both of whose walls end under a third', () => {
    expect(near(pickSnap(p(0.15, 0.072), snapTargets(star([[45, 0.1], [315, 0.3], [90, 0.15]]), 'ground'), 0.05)!.at, p(0.1 * Math.SQRT2, 0.05 * Math.SQRT2), 1e-4)).toBe(true)
    expect(near(pickSnap(p(-0.05, -0.156), snapTargets(star([[180, 0.3], [225, 0.15], [315, 0.15]]), 'ground'), 0.1)!.at, p(-0.0439, -0.15), 1e-4)).toBe(true)
  })

  it("a floor's edge over a wall's line is caught as soon as it is past the junction's corners", () => {
    for (const [thickness, x] of [[0.6, 0.9], [0.6, 0.45], [0.3, 0.45], [0.15, 0.25], [0.15, 0.15]]) {
      const doc = docWith({ a: [0, 0, 5, 0], b: [0, 0, 0, 5] })
      for (const id of ['a', 'b']) doc.walls[id].thickness = thickness
      doc.floors.f = { id: 'f', levelId: 'ground', nodes: [p(x, -2), p(x + 3, -2), p(x + 3, 2), p(x, 2)], height: 0 } as never
      const hit = pickSnap(p(x + 0.03, 0.02), snapTargets(doc, 'ground'), 0.1)
      expect(hit && [hit.at, hit.free], `${thickness} m, edge at ${x}`).toEqual([p(x, 0), undefined])
    }
  })
})
