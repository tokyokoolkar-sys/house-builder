// v38 (SPEC v38 rules 13 and 14): a wrap laid out once, each face drawing its stretch on its own line.
import { Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { WALL_THICKNESS } from '../../../core/constants'
import { defaultPattern } from '../../../core/facadePattern'
import type { Facade, FacadePattern, HouseDoc, Side } from '../../../core/types'
import { tangentAt } from '../../walls/arc'
import { addOpening, docWith, type Ends } from '../../walls/testDocs'
import { wrapChain } from './chain'
import { atsAlong, wrapStretches } from './stretch'
import { expandRepeats } from '../../repeat/expand'
import { wrapDrawOf, wrapLayout, wrapRun, type WrapFaceDraw } from './wrapLayout'

const GAP = 0.05
const D = WALL_THICKNESS / 2 + GAP
const finish = { kind: 'painted' as const, color: 'chalk' as const }
const fixed = (): FacadePattern => ({ ...defaultPattern(), fit: 'fixed' })

/** Puts one wrap `id` on the chain from a face: the layer on every face, `at` following on from `firstAt`. */
function wrap(doc: HouseDoc, wallId: string, side: Side, pattern = fixed(), id = 'w', firstAt = 0): HouseDoc {
  const chain = wrapChain(doc, { wallId, side }, () => true)
  const ats = atsAlong(wrapStretches(doc, chain, GAP), firstAt)
  chain.faces.forEach((face, k) => {
    const layer: Facade = { kind: 'pattern', gap: GAP, depth: 0.1, size: 0.05, spacing: 0.15, finish, pattern, wrap: { id, at: ats[k], back: face.back } }
    doc.walls[face.wallId].facade = { ...doc.walls[face.wallId].facade, [face.side]: layer }
  })
  return doc
}

/** A face-local point (wrap metres along, up, out) in the level's space, as PatternFace places a copy's. */
const world = (draw: WrapFaceDraw, x: number, y: number, z: number) => {
  const matrix = draw.bend ? draw.frame.clone().multiply(draw.bend.place(x)) : draw.frame.clone()
  return new Vector3(x, y, z).applyMatrix4(matrix)
}
const expectSame = (p: Vector3, q: Vector3, label: string) => {
  expect(p.x, label).toBeCloseTo(q.x, 6)
  expect(p.y, label).toBeCloseTo(q.y, 6)
  expect(p.z, label).toBeCloseTo(q.z, 6)
}
/** Every joint's wrap metre lands on one point from the face before it and the face after it, on the cells' line, at any height. */
function expectJointsMeet(doc: HouseDoc, id = 'w') {
  const layout = wrapLayout(doc, id)!
  const { faces, closed } = layout
  for (let k = 0; k < faces.length - (closed ? 0 : 1); k++) {
    const [p, q] = [faces[k], faces[(k + 1) % faces.length]]
    // A ring's last joint is its seam: the wrap's metres there differ by its length, its point is the same.
    const x = p.window.x1
    const xq = closed && k === faces.length - 1 ? q.window.x0 : x
    expect(q.window.x0, `joint ${k}`).toBeCloseTo(xq, 9)
    for (const y of [0.5, 1.2]) expectSame(world(p, x, y, GAP), world(q, xq, y, GAP), `joint ${k} at ${y}`)
  }
}

const L: Record<string, Ends> = { w: [0, 0, 4, 0], v: [4, 0, 4, 3] }
const BOX: Record<string, Ends> = { w1: [0, 0, 4, 0], w2: [4, 0, 4, 4], w3: [4, 4, 0, 4], w4: [0, 4, 0, 0] }

describe('wrapLayout (SPEC v38 rule 13)', () => {
  it('round an L: one face from the first stretch start to the last end, each face its window', () => {
    const doc = wrap(docWith(L), 'w', 'left')
    const layout = wrapLayout(doc, 'w')!
    expect(layout.closed).toBe(false)
    expect(layout.face.start).toBeCloseTo(0, 9)
    expect(layout.face.length).toBeCloseTo(4 + 2 * D + 3, 9)
    expect(layout.faces.map((f) => [f.window.x0, f.window.x1])).toEqual([
      [0, expect.closeTo(4 + D, 9)],
      [expect.closeTo(4 + D, 9), expect.closeTo(4 + 2 * D + 3, 9)],
    ])
    expectJointsMeet(doc)
  })

  it('every joint lands on one point from both faces: both sides, walls either way, a box, curves', () => {
    const cases: [Record<string, Ends>, string, Side, Record<string, number>?][] = [
      [L, 'w', 'left'],
      [L, 'w', 'right'],
      [{ w: [0, 0, 4, 0], v: [4, 3, 4, 0] }, 'w', 'left'],
      [{ w: [0, 0, 4, 0], v: [4, 3, 4, 0] }, 'v', 'left'],
      [BOX, 'w1', 'left'],
      [BOX, 'w2', 'right'],
      [{ p: [0, 0, 4, 0], q: [4, 0, 4, 4] }, 'p', 'left', { q: 1 }],
      [{ p: [0, 0, 4, 0], q: [4, 0, 4, 4] }, 'p', 'right', { p: 0.8, q: -0.8 }],
      [{ p: [0, 0, 4, 0], q: [4, 4, 4, 0] }, 'q', 'left', { p: -0.6, q: 1.2 }],
      [{ s: [0, 0, 4, 0], c: [4, 0, 0, 0] }, 's', 'left', { c: 1.5 }],
      [{ s: [0, 0, 4, 0], c: [4, 0, 0, 0] }, 's', 'right', { c: 1.5 }],
    ]
    for (const [walls, wallId, side, bulges] of cases) {
      const doc = docWith(walls)
      for (const [id, bulge] of Object.entries(bulges ?? {})) doc.walls[id].bulge = bulge
      expectJointsMeet(wrap(doc, wallId, side))
    }
  })

  it('a straight face and an arc tangent to it run on without a step', () => {
    const doc = docWith({ s: [0, 0, 4, 0], c: [4, 0, 8, 4] })
    const h = 4 * (1 - Math.SQRT1_2)
    doc.walls.c.bulge = [h, -h].find((bulge) => tangentAt({ a: doc.walls.c.a, b: doc.walls.c.b, bulge }, 0).x > 0.999)!
    expectJointsMeet(wrap(doc, 's', 'left'))
  })

  it('holds every face’s openings in wrap metres, and the tallest face’s height', () => {
    const doc = docWith({ w: [0, 0, 4, 0], v: [4, 3, 4, 0] })
    addOpening(doc, 'door', 'v', 1)
    doc.walls.w.low = 2
    wrap(doc, 'w', 'left')
    const layout = wrapLayout(doc, 'w')!
    const door = doc.openings.door
    // v runs back: the door 1 m from its start (4, 3) is 2 m from its end, the wrap's way.
    const at = layout.faces[1].at
    expect(layout.face.openings).toEqual([{ x0: expect.closeTo(at + 2 - door.width / 2, 9), x1: expect.closeTo(at + 2 + door.width / 2, 9), y0: door.sill, y1: door.sill + door.height }])
    expect(layout.faces[0].window.y1).toBe(2)
    expect(layout.face.height).toBe(layout.faces[1].window.y1)
    expect(layout.face.height).toBeGreaterThan(2)
    // The lower face draws nothing above its own top.
    const reach = (c: { y: number; scaleY: number }) => c.y + (doc.walls.w.facade!.left!.pattern!.cell.h * c.scaleY) / 2
    expect(layout.faces[0].drawn.copies.every((c) => reach(c) <= 2 + 1e-6 || c.clipped)).toBe(true)
    expect(layout.faces[1].drawn.copies.some((c) => c.y > 2.2)).toBe(true)
  })

  it('a copy across a joint is drawn cut on both faces, counted once', () => {
    const doc = wrap(docWith(L), 'w', 'left')
    const layout = wrapLayout(doc, 'w')!
    const [first, second] = layout.faces
    const joint = first.window.x1
    const across = first.drawn.copies.filter((c) => c.clipped && Math.abs(c.x - joint) < 0.2)
    expect(across.length).toBeGreaterThan(0)
    for (const copy of across) expect(second.drawn.copies.some((c) => c.x === copy.x && c.y === copy.y && c.clipped)).toBe(true)
    const drawn = new Set(layout.faces.flatMap((f) => f.drawn.copies.map((c) => `${c.x}:${c.y}`)))
    expect(layout.counts.copies).toBe(drawn.size)
  })

  it('with Fixed size, a wall leaving the run moves no copy on the walls that stay (SPEC v38 rule 19)', () => {
    const walls: Record<string, Ends> = { u1: [0, 0, 0, 3], u2: [0, 3, 4, 3], u3: [4, 3, 4, 0] }
    const doc = wrap(docWith(walls), 'u2', 'right')
    const before = wrapLayout(doc, 'w')!
    const placed = (layout: NonNullable<ReturnType<typeof wrapLayout>>, wallId: string, from = -Infinity) => {
      const draw = layout.faces.find((f) => f.face.wallId === wallId)!
      return draw.drawn.copies.filter((c) => !c.clipped && c.x > from).map((c) => world(draw, c.x, c.y, GAP).toArray().map((v) => v.toFixed(6)).join(','))
    }
    const u3 = placed(before, 'u3')
    const u2 = placed(before, 'u2', before.faces[1].window.x0 + 0.5)
    // u1 goes; u2, now first, keeps its at.
    delete doc.walls.u1
    const after = wrapLayout(doc, 'w')!
    expect(after.faces.map((f) => f.face.wallId)).toEqual(['u2', 'u3'])
    expect(placed(after, 'u3')).toEqual(u3)
    expect(placed(after, 'u2', before.faces[1].window.x0 + 0.5)).toEqual(u2)
    expect(u3.length).toBeGreaterThan(10)
  })

  it('the run is the one holding the least at, walked its stored way; members it misses are left out', () => {
    const doc = wrap(docWith({ w: [0, 0, 4, 0], v: [4, 3, 4, 0] }), 'v', 'left')
    // Started from v, the wrap runs v a → b, then w back.
    expect(wrapRun(doc, 'w')!.chain.faces).toEqual([
      { wallId: 'v', side: 'left', back: false },
      { wallId: 'w', side: 'right', back: true },
    ])
    // A face elsewhere carrying the same id is not reached.
    const far = docWith({ ...{ w: [0, 0, 4, 0], v: [4, 3, 4, 0] }, x: [10, 10, 14, 10] } as Record<string, Ends>)
    wrap(far, 'v', 'left')
    wrap(far, 'x', 'left', fixed(), 'w', 50)
    expect(wrapLayout(far, 'w')!.faces.map((f) => f.face.wallId)).toEqual(['v', 'w'])
    expect(wrapDrawOf(far, 'x', 'left')).toBeNull()
    expect(wrapDrawOf(far, 'w', 'right')!.draw.face.wallId).toBe('w')
  })

  it('a repeat’s copies of a wrap are a wrap of their own each, laid out as the original, moved', () => {
    const doc = wrap(docWith(L), 'w', 'left')
    doc.repeats.r = { id: 'r', members: [{ kind: 'wall', id: 'w' }, { kind: 'wall', id: 'v' }], along: { x: 10, y: 0, z: 0 }, count: 3 }
    const view = expandRepeats(doc)
    const copies = Object.values(view.walls).filter((wall) => wall.id !== 'w' && wall.id !== 'v')
    expect(copies.length).toBe(4)
    const ids = new Set(copies.map((wall) => wall.facade!.left!.wrap!.id))
    expect(ids.size).toBe(2)
    expect(ids.has('w')).toBe(false)
    const original = wrapLayout(view, 'w')!
    for (const id of ids) {
      const copy = wrapLayout(view, id)!
      expect(copy.faces.length).toBe(2)
      expect(copy.face).toEqual(original.face)
      expect(copy.faces.map((f) => f.window)).toEqual(original.faces.map((f) => f.window))
    }
  })

  it('a face in no wrap, a missing wall, or a wrap no face holds gives none', () => {
    const doc = docWith(L)
    expect(wrapDrawOf(doc, 'w', 'left')).toBeNull()
    expect(wrapDrawOf(doc, 'gone', 'left')).toBeNull()
    expect(wrapLayout(doc, 'nothing')).toBeNull()
  })
})

describe('C2 review', () => {
  it('a big wrap counts its copy cap per face: every face as full as alone', () => {
    // A ring of 40 walls round a circle, each about 4.4 m.
    const n = 40
    const r = (4.4 * n) / (2 * Math.PI)
    const point = (k: number) => [r * Math.cos((2 * Math.PI * k) / n), r * Math.sin((2 * Math.PI * k) / n)]
    const ends = Object.fromEntries(Array.from({ length: n }, (_, k) => [`r${String(k).padStart(2, '0')}`, [...point(k), ...point(k + 1)] as Ends]))
    const doc = wrap(docWith(ends), 'r00', 'right')
    const layout = wrapLayout(doc, 'w')!
    expect(layout.faces.length).toBe(n)
    expect(layout.counts.stopped).toBe(false)
    const tops = layout.faces.map((f) => Math.max(...f.drawn.copies.map((c) => c.y)))
    for (const top of tops) expect(top).toBeGreaterThan(2.5)
  })

  it('the face holding the least at keeps it, though the chain starts before it', () => {
    // A short return w, then v round an inside corner: v's stretch starts later than w's ends, so v's at is the lower.
    const doc = wrap(docWith({ w: [0, 0, 0.2, 0], v: [0.2, 0, 0.2, 3] }), 'v', 'right')
    const stored = Object.fromEntries(Object.values(doc.walls).map((wall) => [wall.id, wall.facade!.right!.wrap!.at]))
    expect(stored.v).toBeLessThan(stored.w)
    const layout = wrapLayout(doc, 'w')!
    expect(Object.fromEntries(layout.faces.map((f) => [f.face.wallId, f.at]))).toEqual(stored)
  })
})
