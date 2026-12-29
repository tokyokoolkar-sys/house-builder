// SPEC v57 rule 9: the next column takes after what was used last, and the browser keeps it.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { DEFAULT_FINISH } from '../../core/finishes'
import { setBase } from '../../core/standing'
import { useHouse } from '../../core/store'
import { useUI } from '../../core/ui'
import { setColumnWidth } from './columnEdit'
import { COLUMN_KEY, readColumnSettings } from './columnSettings'

const settings = () => useUI.getState().columnSettings
const FIRST = useUI.getInitialState().columnSettings

beforeEach(() => {
  const doc = emptyDoc()
  doc.columns.c = { id: 'c', levelId: doc.levels[0].id, at: { x: 0, z: 0 }, section: 'square', width: 0.2, height: 3, finish: DEFAULT_FINISH.steel() }
  useHouse.getState().load(doc)
  useUI.setState({ activeLevelId: doc.levels[0].id, columnSettings: FIRST })
})

describe('what counts as used', () => {
  it('a width and a finish given by hand, not an undo of them', () => {
    setColumnWidth('c', 0.4)
    useHouse.getState().commit('Paint', (draft) => void (draft.columns.c.finish = { kind: 'wood', color: 'forest' }))
    expect(settings()).toMatchObject({ width: 0.4, finish: { kind: 'wood', color: 'forest' } })
    useHouse.getState().undo()
    useHouse.getState().undo()
    expect(settings()).toMatchObject({ width: 0.4, finish: { kind: 'wood', color: 'forest' } })
  })

  it('not another house, nor how tall it became by being lifted', () => {
    const other = structuredClone(useHouse.getState().doc)
    other.columns.c.width = 0.5
    useHouse.getState().load(other)
    setBase('column', 'c', 0.5)
    expect(useHouse.getState().doc.columns.c.height).toBeLessThan(3)
    expect(settings()).toEqual(FIRST)
  })
})

describe('what the browser keeps', () => {
  it('is the section, the width and the finish, written when one of them changes', () => {
    const setItem = vi.fn()
    vi.stubGlobal('localStorage', { setItem, getItem: () => null })
    useUI.getState().setColumnSettings({ height: 2 })
    expect(setItem).not.toHaveBeenCalled()
    useUI.getState().setColumnSettings({ section: 'round' })
    expect(setItem).toHaveBeenCalledExactlyOnceWith(COLUMN_KEY, JSON.stringify({ section: 'round', width: FIRST.width, finish: FIRST.finish }))
    vi.unstubAllGlobals()
  })

  it('reads each field by itself, and none that says nothing sensible', () => {
    const finish = { kind: 'wood', color: '#123456' }
    expect(readColumnSettings(JSON.stringify({ section: 'round', width: 0.3, finish }))).toEqual({ section: 'round', width: 0.3, finish })
    expect(readColumnSettings(JSON.stringify({ section: 'star', width: 0.3, finish: { kind: 'gold', color: '#123456' } }))).toEqual({ width: 0.3 })
    for (const bad of [null, '', '{', '[]', '"round"', '7', '{"width":"0.3"}', '{"width":99}']) expect(readColumnSettings(bad)).toEqual({})
  })
})
