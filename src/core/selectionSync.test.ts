import { beforeEach, describe, expect, it } from 'vitest'
import { useUI } from './ui'

const wall = (id: string) => ({ kind: 'wall' as const, id })

describe('selection and selected stay in step (SPEC v8 Q11)', () => {
  beforeEach(() => useUI.getState().setSelection(null))

  it('a group has no single selection', () => {
    useUI.getState().setSelected([wall('a'), wall('b')])
    expect(useUI.getState().selection).toBeNull()
    useUI.getState().setSelected([wall('a')])
    expect(useUI.getState().selection).toEqual(wall('a'))
  })

  it('setting selection directly carries the group along, and back', () => {
    useUI.setState({ selection: wall('c') })
    expect(useUI.getState().selected).toEqual([wall('c')])
    useUI.setState({ selected: [wall('c'), wall('d')] })
    expect(useUI.getState().selection).toBeNull()
    // With a group selected, selection is already null; clearing goes through the setter.
    useUI.getState().setSelection(null)
    expect(useUI.getState().selected).toEqual([])
  })

  it('switching tool clears the group', () => {
    useUI.getState().setSelected([wall('a'), wall('b')])
    useUI.getState().setTool('wall')
    expect(useUI.getState().selected).toEqual([])
    useUI.getState().setTool('select')
  })
})
