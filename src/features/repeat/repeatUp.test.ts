// Repeat "Up" for walls and columns (SPEC v13 rule 14): each copy stands a step higher, up to 1.2 m and under the top.
import { beforeEach, describe, expect, it } from 'vitest'
import { useHouse } from '../../core/store'
import type { Column, HouseDoc, Repeat } from '../../core/types'
import { useUI } from '../../core/ui'
import { virtualId } from '../../core/virtual'
import { addOpening, docWith } from '../walls/testDocs'
import { breakApart } from './actions'
import { expandRepeats, instancedCopies, missedCopies } from './expand'
import { canGoUp } from './members'

const column = (id: string, x: number, height = 2): Column => ({
  id,
  levelId: 'ground',
  at: { x, z: 3 },
  section: 'square',
  width: 0.2,
  height,
  finish: { kind: 'metal', color: 'charcoal' },
})

/**
 * Up 0.5 a step, and 2.5 m along x, so that the copies never stand on one another: a wall copy right above its member
 * would share its stretch of wall, which Break apart refuses as drawing would.
 */
const upRepeat = (members: Repeat['members'], count = 4): Repeat => ({ id: 'r', members, along: { x: 2.5, y: 0.5, z: 0 }, count })

function house(): HouseDoc {
  const doc = addOpening(docWith({ w: [-9, 0, -7, 0] }), 'o', 'w', 1, 'windowSmall')
  doc.columns.c = column('c', -8)
  return doc
}

beforeEach(() => {
  useUI.setState({ toasts: [], selection: null, selected: [], tool: 'select', activeLevelId: 'ground' })
})

describe('Up in the repeat card', () => {
  it('is offered for walls, columns and shapes, and not for floors or stairs', () => {
    expect(canGoUp({ members: [{ kind: 'wall', id: 'w' }, { kind: 'column', id: 'c' }, { kind: 'shape', id: 's' }] })).toBe(true)
    expect(canGoUp({ members: [{ kind: 'wall', id: 'w' }, { kind: 'floor', id: 'f' }] })).toBe(false)
    expect(canGoUp({ members: [{ kind: 'stair', id: 's' }] })).toBe(false)
  })
})

describe('wall and column copies going up', () => {
  it('raises each wall copy by i × the step, with its window, and leaves out those past 1.2 m', () => {
    const doc = house()
    doc.repeats.r = upRepeat([{ kind: 'wall', id: 'w' }])
    const view = expandRepeats(doc)
    expect(view.walls[virtualId('r', 1, 0, 'w')].base).toBe(0.5)
    expect(view.walls[virtualId('r', 2, 0, 'w')].base).toBe(1)
    // 1.5 m is past the highest a wall may stand.
    expect(view.walls[virtualId('r', 3, 0, 'w')]).toBeUndefined()
    expect(view.openings[virtualId('r', 1, 0, 'o')].wallId).toBe(virtualId('r', 1, 0, 'w'))
    expect(missedCopies(view, 'r')).toBe(1)
  })

  it('raises each column copy, leaving out those whose top would pass the level top', () => {
    const doc = house()
    doc.repeats.r = upRepeat([{ kind: 'column', id: 'c' }])
    const { columnCopies } = instancedCopies(doc, doc.repeats.r)
    // 2 m tall under a 3 m level: at 0.5 and 1 it fits; at 1.5 its top would reach 3.5.
    expect(columnCopies[0].steps.map((s) => s.y)).toEqual([0.5, 1])
    expect(missedCopies(expandRepeats(doc), 'r')).toBe(1)
  })

  it('Break apart writes the copies\' bottoms', () => {
    const doc = house()
    doc.repeats.r = upRepeat([{ kind: 'wall', id: 'w' }, { kind: 'column', id: 'c' }], 3)
    useHouse.getState().load(doc)
    expect(breakApart('r')).toBe(true)
    const after = useHouse.getState().doc
    expect(Object.values(after.walls).map((w) => w.base ?? 0).sort()).toEqual([0, 0.5, 1])
    expect(Object.values(after.columns).map((c) => c.base ?? 0).sort()).toEqual([0, 0.5, 1])
    expect(Object.values(after.openings)).toHaveLength(3)
    expect(after.repeats).toEqual({})
  })

  it('leaves a sideways repeat exactly as before: no bottoms', () => {
    const doc = house()
    doc.repeats.r = { id: 'r', members: [{ kind: 'wall', id: 'w' }, { kind: 'column', id: 'c' }], along: { x: 0, y: 0, z: 2 }, count: 3 }
    const view = expandRepeats(doc)
    expect(Object.values(view.walls).some((w) => 'base' in w)).toBe(false)
    expect(instancedCopies(doc, doc.repeats.r).columnCopies[0].steps).toHaveLength(2)
    expect(missedCopies(view, 'r')).toBe(0)
  })
})
