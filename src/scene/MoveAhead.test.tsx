// v57: the unseen moves come one bite at a time, when the page has nothing else to do, and never after a press.
import { act } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { mountRig, type RigRoot } from './camera/rigHarness'
import { MoveAhead } from './MoveAhead'

const bites = vi.hoisted(() => ({ taken: 0, all: 5 }))
vi.mock('../features/floors/rehearsal', () => ({
  *movesAhead() {
    while (bites.taken < bites.all) {
      bites.taken++
      yield
    }
  },
}))

let rig: RigRoot
let waiting: Map<number, () => void>

beforeEach(async () => {
  bites.taken = 0
  waiting = new Map()
  let asked = 0
  vi.stubGlobal('window', new EventTarget())
  vi.stubGlobal('requestIdleCallback', (work: () => void) => (waiting.set(++asked, work), asked))
  vi.stubGlobal('cancelIdleCallback', (id: number) => void waiting.delete(id))
  rig = await mountRig(<MoveAhead />)
})
afterEach(async () => {
  await rig.unmount()
  vi.unstubAllGlobals()
})

const pictures = (count: number) => act(async () => {
  for (let i = 0; i < count; i++) rig.state().advance(i)
})
/** The page has nothing to do: whatever waits for that is done, but not what it asks for in turn. */
const idle = () => {
  const now = [...waiting.values()]
  waiting.clear()
  now.forEach((work) => work())
}

it('waits for the house to be on the screen, then takes one bite each time, to the last', async () => {
  await pictures(10)
  idle()
  expect(bites.taken).toBe(0)
  await pictures(40)
  const seen = Array.from({ length: 7 }, () => (idle(), bites.taken))
  expect(seen).toEqual([1, 2, 3, 4, 5, 5, 5])
  expect(waiting.size).toBe(0)
})

it.each(['pointerdown', 'keydown'])('takes no more after the first %s', async (press) => {
  await pictures(50)
  idle()
  idle()
  window.dispatchEvent(new Event(press))
  expect(waiting.size).toBe(0)
  idle()
  await pictures(50)
  idle()
  expect(bites.taken).toBe(2)
})

it('takes none when the press comes before the house is there', async () => {
  await pictures(5)
  window.dispatchEvent(new Event('pointerdown'))
  await pictures(50)
  idle()
  expect(bites.taken).toBe(0)
})

it('and none once the scene is gone', async () => {
  await pictures(50)
  await rig.unmount()
  expect(waiting.size).toBe(0)
})
