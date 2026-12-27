// v17 low walls (SPEC v17 rules 8–10): the Height control below the level, joins up to the low top, rooms and railings.
import { beforeEach, describe, expect, it } from 'vitest'
import { useHouse } from '../../core/store'
import type { HouseDoc, Id } from '../../core/types'
import { useUI } from '../../core/ui'
import { setLevelHeight, wallTop } from '../../core/levels'
import { extractGroup, insertClip } from '../../core/group'
import { healJoints } from './place'
import { freeRuns } from '../railings/railingPlace'
import { wallPrisms } from './footprint'
import { wallBands, type Band } from './joins'
import { addOpening, at, docWith, type Ends } from './testDocs'
import { roomsFor } from './useRooms'
import { heightText, setWallHeight } from './wallHeight'

/** A ground level 2.7 m high with these walls; `low` gives some of them a low top. */
function house(walls: Record<Id, Ends>, low: Record<Id, number> = {}): HouseDoc {
  const doc = docWith(walls)
  doc.levels[0].height = 2.7
  for (const [id, top] of Object.entries(low)) doc.walls[id].low = top
  return doc
}

const doc = () => useHouse.getState().doc
const toasts = () => useUI.getState().toasts.map((toast) => toast.message)
const labels = () => useHouse.getState().past.map((entry) => entry.label)

/** The corners of a band's prisms, rounded, for comparing two drawings. */
const corners = (doc: HouseDoc, id: Id, band: Band) =>
  wallPrisms(doc.walls[id], [], band.top, band.ends, band.bottom).map((prism) =>
    prism.corners.map((c) => `${c.x.toFixed(6)},${c.z.toFixed(6)}`),
  )

describe('the Height control below the level (rule 8)', () => {
  beforeEach(() => {
    useHouse.getState().load(house({ w: [0, 0, 4, 0] }))
    useUI.setState({ toasts: [], activeLevelId: 'ground' })
  })

  it('stores a height under the level as low, and clears it back at the level', () => {
    setWallHeight('w', 1.1)
    expect(doc().walls.w.low).toBe(1.1)
    expect(doc().walls.w.height).toBeUndefined()
    expect(doc().walls.w.heightTo).toBeUndefined()
    expect(wallTop(doc(), doc().walls.w)).toBe(1.1)
    expect(heightText(doc(), doc().walls.w)).toBe('Low · 1.1 m')
    setWallHeight('w', 2.7)
    expect(doc().walls.w.low).toBeUndefined()
    expect(wallTop(doc(), doc().walls.w)).toBe(2.7)
    expect(labels()).toEqual(['Wall height', 'Wall height'])
  })

  it('clears a tall height and "up to roof" when made low', () => {
    const raised = house({ w: [0, 0, 4, 0] })
    raised.walls.w.toRoof = true
    useHouse.getState().load(raised)
    setWallHeight('w', 1.2)
    expect(doc().walls.w).toMatchObject({ low: 1.2 })
    expect(doc().walls.w.toRoof).toBeUndefined()
  })

  it('pulls a height under LOW_WALL_MIN up to it', () => {
    setWallHeight('w', 0.2)
    expect(doc().walls.w.low).toBe(0.3)
  })

  it('refuses to go under an opening, naming it', () => {
    useHouse.getState().load(addOpening(house({ w: [0, 0, 4, 0] }), 'd', 'w', 2))
    const before = doc()
    setWallHeight('w', 1)
    expect(doc()).toBe(before)
    expect(labels()).toEqual([])
    expect(toasts()).toEqual(['A door reaches 2.1 m; lower it first'])
  })
})

describe('joins at a low wall (rule 9)', () => {
  it('a lone low wall draws one band up to its top', () => {
    const bands = wallBands(house({ l: [0, 0, 4, 0] }, { l: 1.1 }), 'ground').get('l')!
    expect(bands.map(({ bottom, top }) => [bottom, top])).toEqual([[0, 1.1]])
  })

  it('at an L, the tall wall joins it up to 1.1 and is whole and square above, as a lone wall', () => {
    const l = house({ t: [0, 0, 4, 0], l: [4, 0, 4, 3] }, { l: 1.1 })
    const bands = wallBands(l, 'ground').get('t')!
    expect(bands.map(({ bottom, top }) => [bottom, top])).toEqual([
      [0, 1.1],
      [1.1, 2.7],
    ])
    expect(typeof bands[0].ends[1]).toBe('object')
    const lone = house({ t: [0, 0, 4, 0] })
    const [alone] = wallBands(lone, 'ground').get('t')!
    expect(bands[1].ends).toEqual(alone.ends)
    expect(corners(l, 't', bands[1])).toEqual(corners(lone, 't', { ...alone, bottom: 1.1 }))
  })

  it('at a slanted L too: the mitre stops at the low top', () => {
    const l = house({ t: [0, 0, 4, 0], l: [4, 0, 6, 3] }, { l: 1.1 })
    const bands = wallBands(l, 'ground').get('t')!
    expect(bands.map(({ bottom, top }) => [bottom, top])).toEqual([
      [0, 1.1],
      [1.1, 2.7],
    ])
    const [alone] = wallBands(house({ t: [0, 0, 4, 0] }), 'ground').get('t')!
    expect(bands[1].ends).toEqual(alone.ends)
  })

  it('at a T, the tall walls run whole above 1.1, as with no stem there', () => {
    const t = house({ a: [0, 0, 3, 0], b: [3, 0, 6, 0], s: [3, 0, 4, 3] }, { s: 1.1 })
    const bands = wallBands(t, 'ground')
    const none = wallBands(house({ a: [0, 0, 3, 0], b: [3, 0, 6, 0] }), 'ground')
    for (const id of ['a', 'b']) {
      const upper = bands.get(id)!.at(-1)!
      expect(upper.top).toBe(2.7)
      expect(upper.ends).toEqual(none.get(id)![0].ends)
    }
    expect(bands.get('s')!.map(({ bottom, top }) => [bottom, top])).toEqual([[0, 1.1]])
  })

  it('two low walls of different heights join up to the lower top', () => {
    const bands = wallBands(house({ p: [0, 0, 4, 0], q: [4, 0, 4, 3] }, { p: 1.5, q: 0.9 }), 'ground').get('p')!
    expect(bands.map(({ bottom, top }) => [bottom, top])).toEqual([
      [0, 0.9],
      [0.9, 1.5],
    ])
  })
})

describe('everything else follows (rule 10)', () => {
  /** Two rooms side by side, split by `mid` along x = 3. */
  const split = (low: Record<Id, number>) =>
    house(
      { s1: [0, 0, 3, 0], s2: [3, 0, 6, 0], e: [6, 0, 6, 3], n1: [6, 3, 3, 3], n2: [3, 3, 0, 3], w: [0, 3, 0, 0], mid: [3, 0, 3, 3] },
      low,
    )

  it('a low wall still splits rooms', () => {
    expect(roomsFor(split({ mid: 1.1 }), 'ground')).toHaveLength(2)
  })

  it('a wall under LOW_WALL_RAILING is no wall for "Railing on free edges"; a higher low wall still is', () => {
    const square = [at(0, 0), at(4, 0), at(4, 3), at(0, 3)]
    const walls = { s: [0, 0, 4, 0], e: [4, 0, 4, 3], n: [4, 3, 0, 3], w: [0, 3, 0, 0] } satisfies Record<Id, Ends>
    expect(freeRuns(house(walls), 'ground', square)).toEqual([])
    expect(freeRuns(house(walls, { s: 1 }), 'ground', square)).toEqual([])
    expect(freeRuns(house(walls, { s: 0.6 }), 'ground', square)).toEqual([[at(0, 0), at(4, 0)]])
  })
})

describe('a low wall never heals into another wall (reviewer)', () => {
  it('stays apart from a full wall, or a low wall of another height, on one line', () => {
    for (const low of [{ a: 1.1 }, { a: 1.1, b: 0.6 }] as Record<Id, number>[]) {
      const doc = house({ a: [0, 0, 4, 0], b: [4, 0, 8, 0] }, low)
      healJoints(doc, [at(4, 0)])
      expect(Object.keys(doc.walls).sort()).toEqual(['a', 'b'])
    }
    const same = house({ a: [0, 0, 4, 0], b: [4, 0, 8, 0] }, { a: 1.1, b: 1.1 })
    healJoints(same, [at(4, 0)])
    expect(Object.values(same.walls).map((w) => w.low)).toEqual([1.1])
  })

  it('an "up to roof" wall stays apart from a plain one', () => {
    const doc = house({ a: [0, 0, 4, 0], b: [4, 0, 8, 0] })
    doc.walls.a.toRoof = true
    healJoints(doc, [at(4, 0)])
    expect(Object.keys(doc.walls).sort()).toEqual(['a', 'b'])
  })

  it('moving the stem of a T off a low arm leaves the low arm low and the full arm full', () => {
    const doc = house({ a: [0, 0, 4, 0], b: [4, 0, 8, 0], s: [4, 0, 4, 3], n: [0, 5, 8, 5] }, { a: 1.1 })
    const { clip } = extractGroup(doc, [{ kind: 'wall', id: 's' }] as never)
    const moved = insertClip(doc, clip, { centre: { x: 4, z: 1.5 }, offset: { x: 1, z: 0 } }, { replace: true })
    if ('error' in moved) throw new Error(moved.error)
    const along = Object.values(moved.doc.walls).filter((w) => w.a.z === 0 && w.b.z === 0)
    // whatever splits the move makes, the line is low up to x = 4 and full past it
    for (const w of along) {
      const middle = (w.a.x + w.b.x) / 2
      expect(wallTop(moved.doc, w)).toBe(middle < 4 ? 1.1 : 2.7)
    }
  })
})

describe('lowering the level (reviewer)', () => {
  beforeEach(() => useUI.setState({ toasts: [], activeLevelId: 'ground' }))

  it('makes a low wall no lower than the new height a full wall, in the same commit', () => {
    useHouse.getState().load(house({ p: [0, 0, 4, 0], q: [0, 2, 4, 2] }, { p: 2.5, q: 1.1 }))
    expect(setLevelHeight('ground', 2.5)).toBe(true)
    expect(doc().walls.p.low).toBeUndefined()
    expect(doc().walls.q.low).toBe(1.1)
    expect(labels()).toHaveLength(1)
    useHouse.getState().undo()
    expect(doc().walls.p.low).toBe(2.5)
  })
})
