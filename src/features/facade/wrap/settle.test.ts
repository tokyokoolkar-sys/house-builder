// v38 (SPEC v38 rules 16, 17 and 19): wraps kept whole by every commit and load.
import { beforeEach, describe, expect, it } from 'vitest'
import { useHouse } from '../../../core/store'
import type { HouseDoc } from '../../../core/types'
import { useUI } from '../../../core/ui'
import { arcLength, pointAt } from '../../walls/arc'
import { splitWall } from '../../walls/graph'
import { healJoints, reversedWall } from '../../walls/place'
import { docWith, type Ends } from '../../walls/testDocs'
import { settleWraps } from './settle'
import { brick, patternLayer, wrapped, wrapsOf } from './wrapTestKit'
import { wrapLayout } from './wrapLayout'

const U: Record<string, Ends> = { u1: [0, 0, 0, 3], u2: [0, 3, 4, 3], u3: [4, 3, 4, 0] }
const BOX: Record<string, Ends> = { w1: [0, 0, 4, 0], w2: [4, 0, 4, 4], w3: [4, 4, 0, 4], w4: [0, 4, 0, 0] }
const doc = () => useHouse.getState().doc
const load = (house: HouseDoc) => useHouse.getState().load(house)
const commit = (mutate: (draft: HouseDoc) => void, label = 'Edit') => useHouse.getState().commit(label, mutate)
const settled = (house: HouseDoc, before: HouseDoc | null = null) => {
  const copy = structuredClone(house)
  settleWraps(before, copy)
  return copy
}
/** Each face's window on its line: where its copies stand, as the layout draws them. */
const windows = (house: HouseDoc, id = 'w') =>
  Object.fromEntries(wrapLayout(house, id)!.faces.map((f) => [`${f.face.wallId}:${f.face.side}`, [f.at, f.window.x0, f.window.x1].map((v) => +v.toFixed(9))]))

beforeEach(() => useUI.setState({ viewing: null }))

describe('settleWraps', () => {
  it('leaves a house with no wraps, and a settled one, as they are', () => {
    const plain = docWith(U)
    plain.walls.u1.facade = { left: patternLayer() }
    expect(settled(plain)).toEqual(plain)
    const house = settled(wrapped(docWith(BOX), 'w1', 'left'))
    expect(settled(house)).toEqual(house)
    expect(settled(house, house)).toEqual(house)
  })

  it('drops a wrap from a layer that is no pattern', () => {
    const house = wrapped(docWith(U), 'u1', 'left')
    house.walls.u2.facade!.left = { ...house.walls.u2.facade!.left!, kind: 'louvreV', pattern: undefined }
    const out = settled(house)
    expect(out.walls.u2.facade!.left).not.toHaveProperty('wrap')
  })
})

describe('edits (SPEC v38 rule 16)', () => {
  it('a change to one face goes to every face, each keeping its place, in one undo step', () => {
    load(wrapped(docWith(BOX), 'w1', 'left'))
    const before = wrapsOf(doc())
    commit((d) => {
      d.walls.w3.facade!.left!.pattern!.cell.parts[0].material.color = '#123456'
    })
    for (const id of ['w1', 'w2', 'w3', 'w4']) expect(doc().walls[id].facade!.left!.pattern!.cell.parts[0].material.color, id).toBe('#123456')
    expect(wrapsOf(doc())).toEqual(before)
    expect(useHouse.getState().past.length).toBe(1)
    useHouse.getState().undo()
    expect(doc().walls.w2.facade!.left!.pattern!.cell.parts[0].material.color).not.toBe('#123456')
  })

  it('the gap goes to every face, and every at follows the lines it moves', () => {
    load(wrapped(docWith(BOX), 'w1', 'left'))
    commit((d) => void (d.walls.w2.facade!.left!.gap = 0.15))
    expect(Object.values(doc().walls).map((w) => w.facade!.left!.gap)).toEqual([0.15, 0.15, 0.15, 0.15])
    // Outside corners: each face 4 m and twice (half the wall and the gap) longer.
    const d = 0.075 + 0.15
    expect(doc().walls.w2.facade!.left!.wrap!.at).toBeCloseTo(4 + 2 * d, 9)
  })

  it('a face given another kind leaves; a face left alone keeps the pattern from its own start', () => {
    const house = wrapped(docWith({ w: [0, 0, 4, 0], v: [4, 3, 4, 0] }), 'w', 'left', brick({ band: { x0: 5, x1: 7, y0: 0, y1: 2 } }), 'w', 1)
    const { at, back } = house.walls.v.facade!.right!.wrap!
    expect(back).toBe(true)
    load(house)
    commit((d) => {
      d.walls.w.facade!.left = { kind: 'louvreV', gap: 0.05, depth: 0.1, size: 0.05, spacing: 0.15, finish: d.walls.w.facade!.left!.finish }
    })
    expect(doc().walls.w.facade!.left).not.toHaveProperty('wrap')
    const v = doc().walls.v.facade!.right!
    expect(v).not.toHaveProperty('wrap')
    // v runs back along the wrap: wrap metres X stand at its own at + 3 − X.
    expect(v.pattern!.band).toEqual({ x0: expect.closeTo(at + 3 - 7, 9), x1: expect.closeTo(at + 3 - 5, 9), y0: 0, y1: 2 })
  })
})

describe('re-forming (SPEC v38 rules 17 and 19)', () => {
  it('a wall of an open run deleted at its end: the rest keep the wrap, no face’s copies move', () => {
    load(wrapped(docWith(U), 'u1', 'right'))
    const before = windows(doc())
    useHouse.getState().deleteWall('u1')
    expect(Object.keys(wrapsOf(doc())).sort()).toEqual(['u2:right', 'u3:right'])
    const after = windows(doc())
    expect(after['u3:right']).toEqual(before['u3:right'])
    expect(after['u2:right'][0]).toBe(before['u2:right'][0])
  })

  it('the middle wall deleted: each wall left alone leaves the wrap', () => {
    load(wrapped(docWith(U), 'u1', 'right'))
    useHouse.getState().deleteWall('u2')
    expect(wrapsOf(doc())).toEqual({})
    expect(doc().walls.u1.facade!.right!.kind).toBe('pattern')
  })

  it('a ring that loses a wall becomes an open run; only the face past the old seam moves', () => {
    load(wrapped(docWith(BOX), 'w1', 'left'))
    const before = windows(doc())
    useHouse.getState().deleteWall('w2')
    const after = windows(doc())
    expect(Object.keys(after)).toEqual(['w3:left', 'w4:left', 'w1:left'])
    expect(after['w3:left'][0]).toBe(before['w3:left'][0])
    expect(after['w4:left']).toEqual(before['w4:left'])
    expect(after['w1:left'][0]).not.toBe(before['w1:left'][0])
  })

  it('a split wall’s halves both stay, the copies where they were', () => {
    load(wrapped(docWith(U), 'u1', 'right'))
    const before = wrapLayout(doc(), 'w')!
    commit((d) => void splitWall(d, d.walls.u2, [{ x: 1.5, z: 3 }]))
    const after = wrapLayout(doc(), 'w')!
    expect(after.faces.length).toBe(4)
    expect(after.face).toEqual(before.face)
    const copies = (layout: typeof before) => layout.faces.flatMap((f) => f.drawn.copies.filter((c) => !c.clipped).map((c) => `${c.x.toFixed(6)},${c.y.toFixed(6)}`))
    // Every whole copy before is still drawn (one now cut at the new joint, at most a row's worth).
    const kept = new Set(copies(after))
    const lost = copies(before).filter((c) => !kept.has(c))
    expect(lost.length).toBeLessThanOrEqual(40)
  })

  it('a ring’s seam wall split keeps every copy, whichever way its new piece’s id sorts (C3 review)', () => {
    for (const newId of ['00first', 'zzlast']) {
      load(wrapped(docWith(BOX), 'w1', 'left'))
      const before = windows(doc())
      const uuid = crypto.randomUUID
      crypto.randomUUID = () => newId as ReturnType<typeof crypto.randomUUID>
      try {
        commit((d) => void splitWall(d, d.walls.w1, [{ x: 1.5, z: 0 }]))
      } finally {
        crypto.randomUUID = uuid
      }
      const after = windows(doc())
      expect(after['w1:left'][0], newId).toBe(before['w1:left'][0])
      expect(after[`${newId}:left`][0], newId).toBe(1.5 + before['w1:left'][0])
      for (const key of ['w2:left', 'w3:left', 'w4:left']) expect(after[key], `${newId} ${key}`).toEqual(before[key])
    }
  })

  it('a curved wall the wrap runs back along split: each piece’s at along the face’s line', () => {
    const house = wrapped(docWith({ a: [0, 0, 4, 0], b: [4, 3, 4, 0] }), 'a', 'left')
    house.walls.b.bulge = 0.4
    load(settled(house))
    const before = windows(doc())
    commit((d) => void splitWall(d, d.walls.b, [pointAt(d.walls.b, arcLength(d.walls.b) / 2)]))
    const after = windows(doc())
    expect(Object.keys(after)).toHaveLength(3)
    expect(after['a:left']).toEqual(before['a:left'])
    // The pieces' windows cover the old one, end to end.
    const pieces = Object.entries(after).filter(([k]) => k !== 'a:left').map(([, w]) => w).sort((p, q) => p[1] - q[1])
    expect(pieces[0][1]).toBeCloseTo(before['b:right'][1], 9)
    expect(pieces[1][2]).toBeCloseTo(before['b:right'][2], 9)
    expect(pieces[0][2]).toBeCloseTo(pieces[1][1], 9)
    expect(settled(doc())).toEqual(doc())
  })

  it('a T splits a run in two: the bigger keeps the id, the other a new one, every at kept', () => {
    const chain: Record<string, Ends> = { a: [0, 0, 4, 0], b: [4, 0, 8, 0], c: [8, 0, 8, 4], d: [8, 4, 12, 4] }
    load(wrapped(docWith(chain), 'a', 'left'))
    const before = wrapsOf(doc())
    commit((d) => void (d.walls.t = { ...d.walls.a, id: 't', a: { x: 8, z: 0 }, b: { x: 10, z: -2 }, facade: undefined }))
    const after = wrapsOf(doc())
    expect(after['a:left'].id).toBe('w')
    expect(after['b:left'].id).toBe('w')
    expect(after['c:left'].id).not.toBe('w')
    expect(after['d:left'].id).toBe(after['c:left'].id)
    for (const key of Object.keys(before)) expect(after[key].at, key).toBe(before[key].at)
  })

  it('a wall of a wrap drawn the other way keeps every copy where it was', () => {
    load(wrapped(docWith(U), 'u1', 'right'))
    const before = windows(doc())
    commit((d) => void (d.walls.u2 = reversedWall(d.walls.u2, []).wall))
    expect(wrapsOf(doc())['u2:left']).toMatchObject({ back: true })
    expect(windows(doc())).toEqual({ ...before, 'u2:left': before['u2:right'], 'u2:right': undefined })
  })

  it('two halves of a wrapped wall heal into one, still in the wrap', () => {
    const house = wrapped(docWith({ p: [0, 0, 2, 0], q: [2, 0, 4, 0], v: [4, 0, 4, 3] }), 'p', 'left')
    load(house)
    const before = windows(doc())
    commit((d) => healJoints(d, [{ x: 2, z: 0 }]))
    expect(doc().walls.q).toBeUndefined()
    const after = windows(doc())
    expect(after['p:left']).toEqual([before['p:left'][0], before['p:left'][1], before['q:left'][2]])
    expect(after['v:left']).toEqual(before['v:left'])
  })

  it('two halves of a wall the wrap runs back along heal into one, every copy kept (C3 review)', () => {
    // v drawn first: the wrap runs back along f and s, right side.
    load(wrapped(docWith({ f: [0, 0, 2, 0], s: [2, 0, 4, 0], v: [0, 0, 0, 3] }), 'v', 'left'))
    expect(doc().walls.s.facade!.right!.wrap!.back).toBe(true)
    const before = windows(doc())
    commit((d) => healJoints(d, [{ x: 2, z: 0 }]))
    expect(doc().walls.s).toBeUndefined()
    const after = windows(doc())
    expect(after['v:left']).toEqual(before['v:left'])
    expect(after['f:right']).toEqual([before['s:right'][0], before['s:right'][1], before['f:right'][2]])
  })

  it('a load works out every at again, kept where most faces stand', () => {
    const house = wrapped(docWith(BOX), 'w1', 'left')
    const good = structuredClone(wrapsOf(house))
    house.walls.w3.facade!.left!.wrap!.at = 99
    load(house)
    expect(wrapsOf(doc())).toEqual(good)
  })
})
