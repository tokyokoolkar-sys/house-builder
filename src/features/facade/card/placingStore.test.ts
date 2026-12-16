import { afterEach, describe, expect, it } from 'vitest'
import { useCellEditor } from '../editorStore'
import { openCellEditor, setCardFace, togglePlacing, useFacePlacing } from './placingStore'

afterEach(() => {
  setCardFace(null)
  useCellEditor.getState().close()
})

describe('the card and the face share one store (SPEC v36 rules 11 and 13)', () => {
  it('"Edit cell" opens the cell editor on the wall face through the shared store, and stops placing', () => {
    setCardFace({ kind: 'wall', wallId: 'w', side: 'right' })
    togglePlacing({ ruleIndex: 0, kind: 'point' })
    openCellEditor({ kind: 'wall', wallId: 'w', side: 'right' })
    expect(useCellEditor.getState().target).toEqual({ kind: 'wall', wallId: 'w', side: 'right' })
    expect(useFacePlacing.getState().placing).toBeNull()
  })

  it('pressing the same placing button again stops it; another face drops it', () => {
    setCardFace({ kind: 'wall', wallId: 'w', side: 'left' })
    togglePlacing({ ruleIndex: 1, kind: 'curve' })
    useFacePlacing.setState({ curve: [{ x: 1, z: 1 }] })
    togglePlacing({ ruleIndex: 1, kind: 'curve' })
    expect(useFacePlacing.getState()).toMatchObject({ placing: null, curve: [] })
    togglePlacing({ ruleIndex: 0, kind: 'point' })
    setCardFace({ kind: 'wall', wallId: 'w', side: 'right' })
    expect(useFacePlacing.getState().placing).toBeNull()
  })
})
