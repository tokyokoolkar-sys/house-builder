// SPEC v57 rule 38: Room in the hand on an empty lot, with its one line.
import { expect, it } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { useHouse } from '../../core/store'
import { useUI } from '../../core/ui'
import { enterView, leaveView } from '../view/view'
import { docWith } from '../walls/testDocs'
import { emptyHand, pressName, takePart, useBar } from './barStore'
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

it('the first press on Room keeps it in the hand, whoever begins presses it; the next one empties the hand', () => {
  open(emptyDoc())
  startOnEmptyLot()
  pressName('room', 1)
  // the second click of a quick double press
  pressName('room', 2)
  expect([inHand(), useUI.getState().tool, markup(<HandLine />)]).toEqual(['room', 'room', expect.stringContaining(LINE)])
  pressName('room', 1)
  expect([inHand(), useUI.getState().tool]).toEqual([null, 'select'])
  // Taken by a press, it is put down by the next as anywhere else.
  pressName('room', 1)
  pressName('room', 1)
  expect(inHand()).toBeNull()
})

it('once something stands there, the hand was emptied or another name was pressed, a press on Room is as anywhere else', () => {
  open(emptyDoc())
  startOnEmptyLot()
  useHouse.getState().commit('Draw wall', (draft) => void Object.assign(draft, docWith({ w: [0, 0, 4, 0] })))
  pressName('room', 1)
  expect(inHand()).toBeNull()
  open(emptyDoc())
  startOnEmptyLot()
  // Esc, then its key
  emptyHand()
  takePart('room')
  pressName('room', 1)
  expect(inHand()).toBeNull()
  open(emptyDoc())
  startOnEmptyLot()
  // the keys 2 and 3
  takePart('wall')
  takePart('room')
  pressName('room', 1)
  expect(inHand()).toBeNull()
  open(emptyDoc())
  startOnEmptyLot()
  // what else puts the hand's tool away, as a paste does, then the key
  useUI.getState().setTool('select')
  takePart('room')
  pressName('room', 1)
  expect(inHand()).toBeNull()
  open(emptyDoc())
  startOnEmptyLot()
  pressName('wall', 1)
  pressName('room', 1)
  pressName('room', 1)
  expect(inHand()).toBeNull()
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
