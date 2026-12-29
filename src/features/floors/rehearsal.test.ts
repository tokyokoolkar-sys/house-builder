// v57: the moves nobody sees leave everything of the open house as it was, after every bite of them.
import { expect, it, vi } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { useHouse } from '../../core/store'
import type { HouseDoc } from '../../core/types'
import { useUI } from '../../core/ui'
import { houseView } from '../../core/view'
import { levelRuns } from '../finishes/levelRuns'
import { addOpening, wall } from '../walls/testDocs'
import { roomsFor } from '../walls/useRooms'
import { bodiesRest, floorWallBodies } from './besideWalls'
import { slabsRest } from './besideWindows'
import { levelSlabOutlines } from './fit'
import { movesAhead } from './rehearsal'

function house(): HouseDoc {
  const doc = emptyDoc()
  doc.levels.push({ id: 'up', height: 2.8 })
  for (const { id: levelId } of doc.levels)
    for (const [i, line] of ([[0, 0, 5, 0], [5, 0, 5, 4], [5, 4, 0, 4], [0, 4, 0, 0]] as const).entries()) doc.walls[`${levelId}${i}`] = { ...wall(`${levelId}${i}`, [...line]), levelId }
  addOpening(doc, 'door', 'up0', 2)
  doc.walls.far = wall('far', [9, 0, 12, 0])
  // Shown with its copies: the view of such a house is worked out from the last one (core/view).
  doc.repeats.row = { id: 'row', members: [{ kind: 'wall', id: 'far' }], along: { x: 0, y: 0, z: 2 }, count: 3 }
  return doc
}

it('leaves the open house, its history, the page and the disk alone, and all that was worked out for it', () => {
  const [setItem, open] = [vi.fn(), vi.fn()]
  vi.stubGlobal('localStorage', { getItem: () => null, setItem, removeItem: setItem })
  vi.stubGlobal('indexedDB', { open })
  useHouse.getState().load(house())
  useHouse.getState().commit('a wall', (d) => void (d.walls.up1.thickness = 0.2))
  setItem.mockClear()
  const told = vi.fn()
  const stops = [useHouse.subscribe(told), useUI.subscribe(told)]
  const state = () => {
    const { doc } = useHouse.getState()
    const view = houseView(doc)
    const kept = doc.levels.flatMap(({ id }) => [roomsFor(doc, id), levelRuns(view, id), floorWallBodies(doc, id)])
    return [useHouse.getState(), useUI.getState(), view, bodiesRest(doc), slabsRest(doc), levelSlabOutlines(doc, 'up'), ...kept]
  }
  const [was, said] = [state(), JSON.stringify(useHouse.getState().doc)]
  const moves = movesAhead()
  let bites = 0
  while (!moves.next().done) {
    bites++
    state().forEach((one, i) => expect(one, `bite ${bites}, answer ${i}`).toBe(was[i]))
  }
  // Three moves, none of them refused.
  expect(bites).toBe(18)
  expect(JSON.stringify(useHouse.getState().doc)).toBe(said)
  for (const never of [told, setItem, open]) expect(never).not.toHaveBeenCalled()
  for (const stop of stops) stop()
  vi.unstubAllGlobals()
})
