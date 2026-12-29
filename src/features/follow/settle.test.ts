// v48 (SPEC v48 rules 1-3, 8, 13, 15, 22): followers worked out again in the commit, from the house the change left.
import { describe, expect, it } from 'vitest'
import { emptyDoc } from '../../core/doc'
import type { FloorShape, Follower, HouseDoc, Vec2 } from '../../core/types'
import { derive, NO_LEVEL_ABOVE } from './derive'
import { chainOrder, dropStaleFollowers, followsItself, partsOf } from './links'
import { newFollower } from './pairs'
import { settleFollowers } from './settle'

const at = (x: number, z: number): Vec2 => ({ x, z })
const square = (size = 4) => [at(0, 0), at(size, 0), at(size, size), at(0, size)]
const floor = (id: string, levelId: string, nodes: Vec2[], patch: Partial<FloorShape> = {}): FloorShape =>
  ({ id, levelId, nodes, finish: { kind: 'oak', color: '#b98a5e' }, height: 0, sideFinish: { kind: 'plaster', color: 'chalk' }, ...patch }) as FloorShape

/** A house of `levels` levels stacked 3 m apart, floor f on the ground. */
function house(levels = 2): HouseDoc {
  const doc = emptyDoc()
  doc.levels = Array.from({ length: levels }, (_, i) => ({ id: i === 0 ? 'ground' : `l${i}`, height: 3 }))
  doc.floors.f = floor('f', 'ground', square())
  return doc
}

/** One commit's settle: `change` applied to a copy, then the followers worked out. */
function step(doc: HouseDoc, change: (draft: HouseDoc) => void = () => {}): HouseDoc {
  const draft = structuredClone(doc)
  change(draft)
  settleFollowers(doc, draft)
  return draft
}

/** The house with a Floor above follower F of floor `source`, settled. */
function following(doc: HouseDoc, source = 'f', id = 'F', patch: Partial<Follower> = {}): HouseDoc {
  return step(doc, (draft) => {
    draft.followers = { ...draft.followers, [id]: { ...newFollower(id, 'floor-floor', source), ...patch } as Follower }
  })
}

const madeBy = (doc: HouseDoc, id: string) => Object.values(doc.floors).filter((f) => f.follower === id)

describe('Floor above (SPEC v48 rule 15)', () => {
  it('makes the source outline on the level directly above, at that level floor', () => {
    const doc = following(house())
    const [above] = madeBy(doc, 'F')
    expect(above).toMatchObject({ levelId: 'l1', nodes: square(), height: 0, follower: 'F' })
    expect(above.bulges).toBeUndefined()
  })

  it('follows the source moved, bent and given a point, in the same step', () => {
    const doc = following(house())
    const moved = step(doc, (draft) => {
      draft.floors.f.nodes = draft.floors.f.nodes.map((p) => at(p.x + 1, p.z))
      draft.floors.f.bulges = [0, 0.5, 0, 0]
    })
    expect(madeBy(moved, 'F')[0]).toMatchObject({ nodes: square().map((p) => at(p.x + 1, p.z)), bulges: [0, 0.5, 0, 0] })
    const more = step(moved, (draft) => void draft.floors.f.nodes.splice(1, 0, at(3, -1)))
    expect(madeBy(more, 'F')[0].nodes).toHaveLength(5)
  })

  it('keeps its id, finish, slab edge (v56), hide and lock as the source changes', () => {
    const doc = following(house())
    const id = madeBy(doc, 'F')[0].id
    const painted = step(doc, (draft) => Object.assign(draft.floors[id], { finish: { kind: 'tile', color: '#ffffff' }, edge: { kind: 'brick', color: 'sage' }, hidden: true, locked: true }))
    const moved = step(painted, (draft) => void (draft.floors.f.nodes[2] = at(5, 5)))
    expect(madeBy(moved, 'F')).toEqual([expect.objectContaining({ id, finish: { kind: 'tile', color: '#ffffff' }, edge: { kind: 'brick', color: 'sage' }, hidden: true, locked: true })])
  })

  it('takes no Smooth points, Smooth blend or Roundness of its own (rule 20)', () => {
    const doc = following(house())
    const id = madeBy(doc, 'F')[0].id
    const blended = step(doc, (draft) => Object.assign(draft.floors[id], { smoothBlend: true, roundness: 0.5, smooth: [true, false, false, false] }))
    const [above] = madeBy(blended, 'F')
    expect(above.smoothBlend).toBeUndefined()
    expect(above.roundness).toBeUndefined()
    expect(above.smooth).toBeUndefined()
  })

  it('pulls its edge in by Inset, and pushes it out below 0', () => {
    const doc = following(house(), 'f', 'F', { inset: 0.5 } as Partial<Follower>)
    expect(madeBy(doc, 'F')[0].nodes).toEqual([at(0.5, 0.5), at(3.5, 0.5), at(3.5, 3.5), at(0.5, 3.5)])
    const out = following(house(), 'f', 'F', { inset: -0.5 } as Partial<Follower>)
    expect(madeBy(out, 'F')[0].nodes).toEqual([at(-0.5, -0.5), at(4.5, -0.5), at(4.5, 4.5), at(-0.5, 4.5)])
  })

  it('draws nothing with no level above, or an Inset that leaves nothing, and keeps its record (rule 13)', () => {
    const top = following(house(1))
    expect(madeBy(top, 'F')).toEqual([])
    expect(top.followers?.F).toBeDefined()
    expect(derive(top, top.followers!.F).reason).toBe(NO_LEVEL_ABOVE)
    const doc = following(house())
    const tight = step(doc, (draft) => void ((draft.followers!.F as { inset: number }).inset = 3))
    expect(madeBy(tight, 'F')).toEqual([])
    expect(tight.followers?.F).toBeDefined()
    // Back within what fits, it draws again.
    const back = step(tight, (draft) => void ((draft.followers!.F as { inset: number }).inset = 0))
    expect(madeBy(back, 'F')).toHaveLength(1)
  })

  it('moves to the level above the source when the source moves level (round 3 Q6)', () => {
    const doc = following(house(3))
    const moved = step(doc, (draft) => void (draft.floors.f.levelId = 'l1'))
    expect(madeBy(moved, 'F')[0].levelId).toBe('l2')
  })
})

describe('chains (SPEC v48 rules 2 and 3)', () => {
  /** f on the ground, then A, B and C each the floor above the one before: four parts. */
  function chain(): HouseDoc {
    let doc = following(house(4), 'f', 'A')
    doc = following(doc, madeBy(doc, 'A')[0].id, 'B')
    return following(doc, madeBy(doc, 'B')[0].id, 'C')
  }

  it('updates a chain of four parts in one step', () => {
    const doc = chain()
    expect(madeBy(doc, 'C')[0].levelId).toBe('l3')
    const moved = step(doc, (draft) => void (draft.floors.f.nodes[2] = at(6, 6)))
    for (const id of ['A', 'B', 'C']) expect(madeBy(moved, id)[0].nodes[2]).toEqual(at(6, 6))
  })

  it('settles sources first, whatever order the house keeps them in', () => {
    const doc = chain()
    const reordered = { ...doc, followers: { C: doc.followers!.C, B: doc.followers!.B, A: doc.followers!.A } }
    expect(chainOrder(reordered).map((f) => f.id)).toEqual(['A', 'B', 'C'])
  })

  it('drops a follower that follows itself, its part kept as it is', () => {
    const doc = following(house())
    const part = madeBy(doc, 'F')[0]
    const looped = structuredClone(doc)
    looped.followers!.F.source = part.id
    expect(followsItself(looped, looped.followers!.F)).toBe(true)
    dropStaleFollowers(looped)
    expect(looped.followers).toBeUndefined()
    const free = { ...part }
    delete free.follower
    expect(looped.floors[part.id]).toEqual(free)
  })
})

describe('deleting (SPEC v48 rule 8)', () => {
  it('a source deleted: the follower goes, its part stays as drawn', () => {
    const doc = following(house())
    const part = madeBy(doc, 'F')[0]
    const gone = step(doc, (draft) => void delete draft.floors.f)
    expect(gone.followers).toBeUndefined()
    const free = { ...part }
    delete free.follower
    expect(gone.floors[part.id]).toEqual(free)
  })

  it('a follower part deleted: the follower goes with all its parts', () => {
    const doc = following(house())
    const part = madeBy(doc, 'F')[0]
    const gone = step(doc, (draft) => void delete draft.floors[part.id])
    expect(gone.followers).toBeUndefined()
    expect(gone.floors[part.id]).toBeUndefined()
    expect(gone.floors.f).toBeDefined()
  })

  it('the level above deleted: the follower goes with it', () => {
    const doc = following(house())
    const part = madeBy(doc, 'F')[0]
    const gone = step(doc, (draft) => {
      draft.levels = draft.levels.slice(0, 1)
      delete draft.floors[part.id]
    })
    expect(gone.followers).toBeUndefined()
  })
})

describe('a still point (SPEC v48 rule 22)', () => {
  it('leaves a house with no followers untouched, every collection the same object', () => {
    const doc = house()
    const draft = structuredClone(doc)
    const floors = draft.floors
    settleFollowers(doc, draft)
    expect(draft).toEqual(doc)
    expect(draft.floors).toBe(floors)
    expect('followers' in draft).toBe(false)
  })

  it('settles twice as once, and an edit elsewhere leaves the follower part as it was', () => {
    const doc = following(house())
    const again = step(doc)
    expect(JSON.stringify(again)).toBe(JSON.stringify(doc))
    const elsewhere = step(doc, (draft) => void (draft.floors.g = floor('g', 'ground', square(1).map((p) => at(p.x + 8, p.z)))))
    expect(JSON.stringify(madeBy(elsewhere, 'F'))).toBe(JSON.stringify(madeBy(doc, 'F')))
  })

  it('keeps a part read back with its fields in another order as it is', () => {
    const doc = following(house())
    const part = madeBy(doc, 'F')[0]
    const shuffled = structuredClone(doc)
    shuffled.floors[part.id] = Object.fromEntries(Object.entries(part).reverse()) as FloorShape
    const after = step(shuffled)
    expect(Object.keys(after.floors[part.id])).toEqual(Object.keys(shuffled.floors[part.id]))
  })
})

describe('partsOf', () => {
  it('reads a follower part from its own kind only', () => {
    const doc = following(house())
    expect(partsOf(doc, doc.followers!.F)).toHaveLength(1)
    expect(partsOf(doc, { id: 'F', pair: 'floor-columns' })).toEqual([])
  })
})
