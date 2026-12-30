// v57 (SPEC v57 rule 15): where a message and what a label in the scene says go when a panel is in the way.
import { expect, it } from 'vitest'
import type { ScreenRect } from './barPlace'
import { freePlace } from './freePlace'

const view = { left: 16, top: 16, right: 1264, bottom: 784 }
const size = { width: 200, height: 40 }
const block = (left: number, top: number, right: number, bottom: number): ScreenRect => ({ left, top, right, bottom })
const place = (x: number, y: number, blocks: ScreenRect[], own = size) => freePlace({ at: { x, y }, size: own, blocks, view, gap: 10 })

it('stays where it is with nothing in the way, and inside the window', () => {
  expect(place(600, 400, [])).toEqual(block(500, 380, 700, 420))
  expect(place(-50, 900, [])).toEqual(block(16, 744, 216, 784))
})

it('goes to the nearest side of a panel, with a gap', () => {
  const panel = block(400, 300, 900, 700)
  expect(place(650, 320, [panel])).toEqual(block(550, 250, 750, 290))
  expect(place(420, 500, [panel])).toEqual(block(190, 480, 390, 520))
})

it('goes round two panels that stand side by side', () => {
  // Between them there are 100 px: no room for 200.
  const found = place(650, 500, [block(300, 300, 600, 700), block(700, 300, 1000, 700)])
  expect(found).toEqual(block(550, 250, 750, 290))
})

it('says so when there is no free place, and does not lie on a panel then', () => {
  expect(place(600, 400, [block(0, 0, 1280, 800)])).toBeNull()
  expect(place(600, 400, [], { width: 1300, height: 40 })).toBeNull()
})
