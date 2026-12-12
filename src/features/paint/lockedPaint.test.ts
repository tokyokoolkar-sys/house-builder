// What the brush does with a locked object (SPEC v14 rule 14): a hit on it paints nothing.
import { beforeEach, describe, expect, it } from 'vitest'
import type { PickTag } from '../../core/pick'
import { useHouse } from '../../core/store'
import { setLocked } from '../../core/visibility'
import { docWith } from '../walls/testDocs'
import { isLockedHit } from './brush'

beforeEach(() => {
  useHouse.getState().load(docWith({ a: [0, 0, 4, 0], b: [0, 4, 4, 4] }))
})

describe('isLockedHit', () => {
  it('a hit on a locked wall is locked, and one on an unlocked wall is not', () => {
    setLocked([{ kind: 'wall', id: 'a' }], true)
    const doc = useHouse.getState().doc
    expect(isLockedHit(doc, { selection: { kind: 'wall', id: 'a' } } as PickTag)).toBe(true)
    expect(isLockedHit(doc, { selection: { kind: 'wall', id: 'b' } } as PickTag)).toBe(false)
  })

  it('a room is never locked', () => {
    setLocked([{ kind: 'wall', id: 'a' }], true)
    expect(isLockedHit(useHouse.getState().doc, { room: { levelId: 'ground', id: 'x' } } as unknown as PickTag)).toBe(false)
  })
})
