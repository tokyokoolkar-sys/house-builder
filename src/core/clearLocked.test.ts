// Clear the lot keeps what locked objects stand on, and says so when only locked objects are left (SPEC v14 rule 4).
import { beforeEach, describe, expect, it } from 'vitest'
import { docWith } from '../features/walls/testDocs'
import { useHouse } from './store'
import type { FreeShape } from './types'
import { useUI } from './ui'

const attachedTo = (wallId: string): FreeShape => ({
  id: 'sh',
  levelId: 'ground',
  kind: 'box',
  mode: 'solid',
  at: { x: 1, z: 0 },
  lift: 1,
  size: { x: 0.5, y: 0.5, z: 0.5 },
  rotation: { yaw: 0, pitch: 0, roll: 0 },
  finish: { kind: 'plaster', color: 'chalk' },
  attach: { wallId, offset: 1, side: 'left' },
})

beforeEach(() => {
  useUI.setState({ toasts: [], selection: null, selected: [] })
})

describe('clear the lot and locked objects', () => {
  it('a locked attached shape keeps the wall it hangs on, so nothing dangles', () => {
    const doc = docWith({ a: [0, 0, 4, 0], b: [0, 4, 4, 4] })
    doc.shapes.sh = { ...attachedTo('a'), locked: true }
    useHouse.getState().load(doc)
    expect(useHouse.getState().clearLot()).toBe(true)
    const after = useHouse.getState().doc
    expect(Object.keys(after.walls)).toEqual(['a'])
    expect(after.shapes.sh.attach?.wallId).toBe('a')
  })

  it('with only locked objects left, nothing is committed and the toast says so', () => {
    const doc = docWith({})
    doc.columns.c = { id: 'c', levelId: 'ground', at: { x: 2, z: 3 }, section: 'round', width: 0.2, height: 2.8, finish: { kind: 'metal', color: '#6e757d' }, locked: true } as never
    useHouse.getState().load(doc)
    const before = useHouse.getState().past.length
    expect(useHouse.getState().clearLot()).toBe(false)
    expect(useHouse.getState().past).toHaveLength(before)
    expect(useUI.getState().toasts.map((t) => t.message)).toContain('Only locked objects are left')
    expect(Object.keys(useHouse.getState().doc.columns)).toEqual(['c'])
  })
})
