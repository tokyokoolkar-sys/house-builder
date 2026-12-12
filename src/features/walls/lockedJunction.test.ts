// A corner shared with a locked wall does not move (SPEC v14 rule 14): the move is refused "Locked" and nothing changes.
import { describe, expect, it } from 'vitest'
import { docWith } from './testDocs'
import { moveJunction } from './junction'
import { lockedWallChanged } from '../../core/lockFlags'
import type { HouseDoc } from '../../core/types'

const at = (x: number, z: number) => ({ x, z })

/** An L: wall a runs east to the corner (4, 0), wall b runs on from it north to (4, 4). */
function corner(lock: 'a' | 'b' | null): HouseDoc {
  const doc = docWith({ a: [0, 0, 4, 0], b: [4, 0, 4, 4] })
  if (lock) doc.walls[lock].locked = true
  return doc
}

describe('a shared corner with a locked wall', () => {
  it('is refused "Locked" when the locked wall is the one the corner is on the far side of', () => {
    const doc = corner('b')
    const before = JSON.stringify(doc)
    expect(moveJunction(doc, 'ground', at(4, 0), at(3, 0.5))).toEqual({ error: 'Locked' })
    expect(JSON.stringify(doc)).toBe(before)
  })

  it('is refused "Locked" when the dragged wall is the one locked', () => {
    const doc = corner('a')
    const before = JSON.stringify(doc)
    expect(moveJunction(doc, 'ground', at(4, 0), at(3, 0.5))).toEqual({ error: 'Locked' })
    expect(JSON.stringify(doc)).toBe(before)
  })

  it('still moves when neither wall is locked', () => {
    const doc = corner(null)
    expect('doc' in moveJunction(doc, 'ground', at(4, 0), at(3, 0.5))).toBe(true)
  })

  it('a no-op move is not refused', () => {
    expect('doc' in moveJunction(corner('a'), 'ground', at(4, 0), at(4, 0))).toBe(true)
  })

  it('lockedWallChanged sees a locked wall that is moved, split or removed', () => {
    const doc = corner('b')
    const moved = structuredClone(doc)
    moved.walls.b.b = at(4, 5)
    expect(lockedWallChanged(doc, moved)).toBe(true)
    const removed = structuredClone(doc)
    delete removed.walls.b
    expect(lockedWallChanged(doc, removed)).toBe(true)
    expect(lockedWallChanged(doc, structuredClone(doc))).toBe(false)
  })
})
