import { beforeEach, describe, expect, it } from 'vitest'
import { GROUND_LEVEL_ID } from '../../core/constants'
import { emptyDoc } from '../../core/doc'
import { DEFAULT_FINISH } from '../../core/finishes'
import { useHouse } from '../../core/store'
import type { Railing } from '../../core/types'
import { commitRailingEdit, moveWhole, movePoint, useRailingEditDraft } from './railingDrag'

const railing: Railing = {
  id: 'r',
  levelId: GROUND_LEVEL_ID,
  nodes: [{ x: 0, z: 0 }, { x: 2, z: 0 }, { x: 2, z: 2 }],
  kind: 'bars',
  height: 1,
  finish: DEFAULT_FINISH.steel(),
}

beforeEach(() => {
  useHouse.getState().load({ ...emptyDoc(), railings: { r: railing } })
  useRailingEditDraft.getState().setEdit(null)
})

describe('railing handles: the moves', () => {
  it('movePoint moves one point and leaves the others', () => {
    const moved = movePoint(railing, 1, { x: 3, z: -1 })
    expect(moved.nodes).toEqual([{ x: 0, z: 0 }, { x: 3, z: -1 }, { x: 2, z: 2 }])
    expect(railing.nodes[1]).toEqual({ x: 2, z: 0 })
  })

  it('moveWhole moves every point by the same offset, and keeps the rest of the railing', () => {
    const moved = moveWhole(railing, 1, -0.5)
    expect(moved.nodes).toEqual([{ x: 1, z: -0.5 }, { x: 3, z: -0.5 }, { x: 3, z: 1.5 }])
    expect(moved.height).toBe(railing.height)
    expect(moved.kind).toBe(railing.kind)
  })
})

describe('railing handles: one commit per drag', () => {
  it('a release writes the dragged railing as one undo step, and undo puts the railing back', () => {
    const before = useHouse.getState().doc
    expect(commitRailingEdit('Move railing point', before, movePoint(railing, 0, { x: -1, z: 0 }))).toBe(true)
    expect(useHouse.getState().doc.railings.r.nodes[0]).toEqual({ x: -1, z: 0 })
    useHouse.getState().undo()
    expect(useHouse.getState().doc.railings.r.nodes[0]).toEqual({ x: 0, z: 0 })
  })

  it('a house changed while the button was held (an undo) commits nothing', () => {
    const pressedOn = useHouse.getState().doc
    useHouse.getState().load({ ...emptyDoc(), railings: { r: railing } })
    expect(commitRailingEdit('Move railing', pressedOn, moveWhole(railing, 1, 1))).toBe(false)
    expect(useHouse.getState().doc.railings.r.nodes[0]).toEqual({ x: 0, z: 0 })
  })
})
