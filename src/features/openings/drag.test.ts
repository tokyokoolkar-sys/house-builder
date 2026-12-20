import { describe, expect, it } from 'vitest'
import { OPENING_PRESETS } from '../../core/constants'
import { emptyDoc } from '../../core/doc'
import type { HouseDoc, Opening } from '../../core/types'
import type { OpeningGhost } from './ghostStore'
import { isDragging, releasePlace } from './drag'

const releaseOffset = (doc: HouseDoc, ghost: OpeningGhost | null, id: string) => releasePlace(doc, ghost, id)?.offset ?? null

// A 4 m wall with a door at its centre and a small window near the east end.
function house(): HouseDoc {
  const doc = emptyDoc()
  doc.walls.w = {
    id: 'w',
    levelId: 'ground',
    a: { x: 0, z: 0 },
    b: { x: 4, z: 0 },
    bulge: 0,
    finish: {
      left: { kind: 'plaster', color: 'chalk' },
      right: { kind: 'plaster', color: 'chalk' },
    },
  }
  const door: Opening = {
    id: 'd',
    wallId: 'w',
    offset: 2,
    flip: false,
    frame: { kind: 'painted', color: '#f6f1e7' },
    leaf: { kind: 'wood', color: '#b98a5e' },
    ...structuredClone(OPENING_PRESETS.door),
  }
  const window: Opening = {
    id: 'x',
    wallId: 'w',
    offset: 3.5,
    flip: false,
    frame: { kind: 'painted', color: '#f6f1e7' },
    leaf: { kind: 'wood', color: '#b98a5e' },
    ...structuredClone(OPENING_PRESETS.windowSmall),
  }
  doc.openings.d = door
  doc.openings.x = window
  return doc
}

const press = (id: string, offset: number): OpeningGhost => ({
  wallId: 'w',
  offset,
  movingId: id,
})

describe('a drag on a selected opening', () => {
  it('a plain click, with no movement, is not a drag and commits nothing', () => {
    const ghost = press('d', 2)
    expect(isDragging(ghost, 'd', 2)).toBe(false)
    expect(releaseOffset(house(), ghost, 'd')).toBeNull()
  })

  it('a release on a valid, changed spot commits that offset', () => {
    const ghost = press('d', 1)
    expect(isDragging(ghost, 'd', 2)).toBe(true)
    expect(releaseOffset(house(), ghost, 'd')).toBe(1)
  })

  it('a release on an invalid spot reverts, committing nothing', () => {
    // Centred at 3.0 the door spans [2.55, 3.45], which overlaps the window.
    expect(releaseOffset(house(), press('d', 3), 'd')).toBeNull()
  })

  it('a release back on the original spot commits nothing', () => {
    const doc = house()
    expect(releaseOffset(doc, press('d', 1), 'd')).toBe(1)
    expect(releaseOffset(doc, press('d', 2), 'd')).toBeNull()
  })

  it('a release that is not for this opening commits nothing', () => {
    expect(releaseOffset(house(), press('x', 1), 'd')).toBeNull()
    expect(isDragging(press('x', 1), 'd', 2)).toBe(false)
  })

  it('with no press at all, nothing is dragged or committed', () => {
    expect(isDragging(null, 'd', 2)).toBe(false)
    expect(releaseOffset(house(), null, 'd')).toBeNull()
  })
})
