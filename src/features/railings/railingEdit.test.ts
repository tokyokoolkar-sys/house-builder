import { beforeEach, describe, expect, it } from 'vitest'
import { GROUND_LEVEL_ID } from '../../core/constants'
import { emptyDoc } from '../../core/doc'
import { useHouse } from '../../core/store'
import type { FloorShape, Railing } from '../../core/types'
import { useUI } from '../../core/ui'
import { addFreeEdgeRailings, editRailing, finishRailing } from './railingEdit'

const square = [{ x: 0, z: 0 }, { x: 4, z: 0 }, { x: 4, z: 4 }, { x: 0, z: 4 }]
const floor: FloorShape = { id: 'f', levelId: GROUND_LEVEL_ID, nodes: square, finish: { kind: 'oak', color: 'chalk' }, height: 1.2, sideFinish: { kind: 'plaster', color: 'chalk' } }

const railing: Railing = { id: 'r', levelId: GROUND_LEVEL_ID, nodes: [{ x: 0, z: 0 }, { x: 2, z: 0 }], kind: 'bars', height: 1, finish: { kind: 'metal', color: 'ink' } }

beforeEach(() => {
  const doc = { ...emptyDoc(), floors: { f: floor }, railings: { r: railing } }
  useHouse.getState().load(doc)
  useUI.setState({ selection: null, selected: [] })
})

describe('railing commits', () => {
  it('adds a railing on every free edge of a floor in one commit, and nothing the second time', () => {
    expect(addFreeEdgeRailings({ kind: 'floor', id: 'f' })).toBe(true)
    const after = Object.keys(useHouse.getState().doc.railings).length
    expect(after).toBe(2)
    // The first press railed the whole outline; the second has nothing to add.
    expect(addFreeEdgeRailings({ kind: 'floor', id: 'f' })).toBe(false)
    expect(Object.keys(useHouse.getState().doc.railings)).toHaveLength(after)
  })

  it('edits a railing height within RAILING_MIN..RAILING_MAX, one commit per change', () => {
    editRailing('r', { height: 9 })
    expect(useHouse.getState().doc.railings.r.height).toBe(1.5)
    editRailing('r', { kind: 'glass' })
    expect(useHouse.getState().doc.railings.r.kind).toBe('glass')
  })

  it('a kind change pulls the height into the new kind\'s range, one undo step (SPEC v19 rule 7)', () => {
    editRailing('r', { kind: 'picket' })
    editRailing('r', { height: 1.8 })
    expect(useHouse.getState().doc.railings.r).toMatchObject({ kind: 'picket', height: 1.8 })
    const steps = useHouse.getState().past.length
    editRailing('r', { kind: 'bars' })
    expect(useHouse.getState().doc.railings.r).toMatchObject({ kind: 'bars', height: 1.5 })
    expect(useHouse.getState().past.length).toBe(steps + 1)
    useHouse.getState().undo()
    expect(useHouse.getState().doc.railings.r).toMatchObject({ kind: 'picket', height: 1.8 })
  })

  it('finishes a railing through its points, needing two', () => {
    expect(finishRailing([{ x: 1, z: 1 }])).toBe(false)
    expect(finishRailing([{ x: 1, z: 1 }, { x: 3, z: 1 }])).toBe(true)
    const added = Object.values(useHouse.getState().doc.railings).find((r) => r.nodes[0].x === 1)
    expect(added).toMatchObject({ levelId: GROUND_LEVEL_ID, kind: 'bars', height: 1 })
  })
})
