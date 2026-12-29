// SPEC v57 rule 38: Room in the hand on an empty lot, with its one line.
import { expect, it } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { useHouse } from '../../core/store'
import { useUI } from '../../core/ui'
import { enterView, leaveView } from '../view/view'
import { docWith } from '../walls/testDocs'
import { emptyHand, takePart, useBar } from './barStore'
import { startOnEmptyLot } from './firstRoom'
import { HandLine } from './HandLine'
import { markup, open } from './testBar'

const LINE = 'Drag on the grass to make your first room'
const inHand = () => useBar.getState().part

it('Room is in the hand, and its line goes when something is built or Room is put down', () => {
  open(emptyDoc())
  startOnEmptyLot()
  // The page asks twice while it is developed.
  startOnEmptyLot()
  expect([inHand(), useUI.getState().tool]).toEqual(['room', 'room'])
  expect(markup(<HandLine />)).toContain(LINE)
  useHouse.getState().commit('Draw wall', (draft) => void Object.assign(draft, docWith({ w: [0, 0, 4, 0] })))
  expect([inHand(), markup(<HandLine />)]).toEqual(['room', ''])
  useHouse.getState().undo()
  expect(markup(<HandLine />)).toContain(LINE)
  emptyHand()
  expect([inHand(), markup(<HandLine />)]).toEqual([null, ''])
})

it('a house that is opened after an empty lot does not find Room in the hand, and leaves any other part there', () => {
  open(emptyDoc())
  startOnEmptyLot()
  useHouse.getState().load(docWith({ w: [0, 0, 4, 0] }))
  startOnEmptyLot()
  expect([inHand(), useUI.getState().tool]).toEqual([null, 'select'])
  takePart('window')
  startOnEmptyLot()
  expect(inHand()).toBe('window')
  emptyHand()
})

it('a lot with anything on it is left as it is, and so is View mode', () => {
  open(docWith({ w: [0, 0, 4, 0] }))
  startOnEmptyLot()
  expect(inHand()).toBeNull()
  open(emptyDoc())
  enterView()
  startOnEmptyLot()
  expect(useUI.getState().viewing).not.toBeNull()
  leaveView()
})
