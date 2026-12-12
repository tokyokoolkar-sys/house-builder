// The node a finger picked is that finger's, on that object (SPEC v20 20c rule 5): a mouse or pen press lets it go,
// and so does the selection moving to another object; a selection set again to the same object keeps it.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { notePointer, useLastPointer } from './pointer'
import { useHouse } from './store'
import { useUI } from './ui'

const PICK = { kind: 'floor', id: 'f', index: 1 } as const

beforeEach(() => {
  // The store module wires the release; loading it is all a test needs.
  void useHouse
  useLastPointer.setState({ kind: 'touch' })
  useUI.setState({ selection: { kind: 'floor', id: 'f' }, selected: [{ kind: 'floor', id: 'f' }] })
  // Picked once the floor is selected, as a tap on its node does.
  useUI.setState({ pickedNode: PICK })
})
afterEach(() => {
  useLastPointer.setState({ kind: 'mouse' })
  useUI.setState({ selection: null, selected: [], pickedNode: null })
})

describe('the picked node is let go', () => {
  it('when a mouse presses', () => {
    notePointer({ pointerType: 'mouse' })
    expect(useUI.getState().pickedNode).toBeNull()
  })

  it('when a pen presses', () => {
    notePointer({ pointerType: 'pen' })
    expect(useUI.getState().pickedNode).toBeNull()
  })

  it('not when a finger presses again', () => {
    notePointer({ pointerType: 'touch' })
    expect(useUI.getState().pickedNode).toEqual(PICK)
  })

  it('when the selection moves to another object', () => {
    useUI.getState().setSelection({ kind: 'wall', id: 'w' })
    expect(useUI.getState().pickedNode).toBeNull()
  })

  it('not when the same object is selected again', () => {
    useUI.getState().setSelection({ kind: 'floor', id: 'f' })
    expect(useUI.getState().pickedNode).toEqual(PICK)
  })
})
