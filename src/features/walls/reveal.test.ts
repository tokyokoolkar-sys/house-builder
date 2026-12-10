import { describe, expect, it } from 'vitest'
import { OPENING_PRESETS } from '../../core/constants'
import type { Opening, OpeningDepth } from '../../core/types'
import { wallBoxes } from './wallShape'

/** A window of the given depth, 1 m wide, on a 6 m wall: its sill at 0.9 m and head at 2.1 m. */
const windowAt = (depth?: OpeningDepth) =>
  ({ ...OPENING_PRESETS.windowSmall, id: 'o', wallId: 'w', offset: 3, width: 1, sill: 0.9, height: 1.2, flip: false, depth }) as Opening

describe('reveals of a set-back opening', () => {
  it('gives the faces round a recess the finish of the side it opens to', () => {
    const boxes = wallBoxes(6, [windowAt('left')], 2.7, [0, 0])
    const jamb = boxes.find((box) => box.to === 2.5)!
    const sill = boxes.find((box) => box.overOpening && box.top === 0.9)!
    const head = boxes.find((box) => box.overOpening && box.bottom === 2.1)!
    const after = boxes.find((box) => box.from === 3.5)!
    expect(jamb.reveal).toEqual({ plus: 'right' })
    expect(sill.reveal).toEqual({ top: 'right' })
    expect(head.reveal).toEqual({ bottom: 'right' })
    expect(after.reveal).toEqual({ minus: 'right' })
  })

  it('keeps the chalk on a middle opening and on a wall with no opening set back', () => {
    expect(wallBoxes(6, [windowAt('middle')], 2.7, [0, 0]).some((box) => box.reveal)).toBe(false)
    expect(wallBoxes(6, [windowAt(undefined)], 2.7, [0, 0]).some((box) => box.reveal)).toBe(false)
  })

  it('shows the finish of the right face on the jambs of a recess to the left', () => {
    const boxes = wallBoxes(6, [windowAt('right')], 2.7, [0, 0])
    expect(boxes.find((box) => box.to === 2.5)!.reveal).toEqual({ plus: 'left' })
  })
})
