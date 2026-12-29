// v55 (SPEC v55 rules 36, 37 and 51): what the bar shows of one selected stair, railing or opening.
import { beforeEach, describe, expect, it } from 'vitest'
import { useHouse } from '../../core/store'
import { useUI } from '../../core/ui'
import { setHidden, setLocked } from '../../core/visibility'
import { STAIR_THROUGH_WALL } from '../stairs/stairRules'
import { unlink } from '../follow/followEdit'
import { setRailingLook } from '../railings/railingEdit'
import { pressEscape, setMenu, setMore, useBar } from './barStore'
import { barThing } from './barThing'
import { SelectionBar } from './SelectionBar'
import { barHouse, FOLLOWING, followedHouse, markup, names, open } from './testBar'

const bar = () => markup(<SelectionBar />)
const ICONS = ['Turn left', 'Turn right', 'Duplicate', 'Delete', 'Hide', 'Lock']

beforeEach(() => open(barHouse()))

describe('what has a bar', () => {
  it('is one stair, railing or opening, and a follower’s railings together', () => {
    expect(barThing()).toBeNull()
    expect(bar()).toBe('')
    for (const [kind, id] of [['stair', 's'], ['railing', 'r'], ['void', 'v']] as const) {
      open(barHouse(), { kind, id })
      expect(barThing()).toEqual({ kind, id, count: 1 })
      expect(names(bar()).slice(-20)).toEqual(expect.arrayContaining(ICONS))
    }
    open(followedHouse(), ...FOLLOWING)
    expect(barThing()).toEqual({ kind: 'railing', id: 'x', count: 3 })
    expect(bar()).toContain('Railing · 3')
  })

  it('is nothing else: other things, several of them, another tool and View mode', () => {
    open(followedHouse(), { kind: 'floor', id: 'f' })
    expect(barThing()).toBeNull()
    open(barHouse(), { kind: 'stair', id: 's' }, { kind: 'railing', id: 'r' })
    expect(barThing()).toBeNull()
    open(barHouse(), { kind: 'stair', id: 's' })
    useUI.setState({ tool: 'paint' })
    expect(barThing()).toBeNull()
  })
})

describe('the bar', () => {
  it('has a stair’s handrail, which the others have not', () => {
    open(barHouse({ stair: { handrail: 'right' } }), { kind: 'stair', id: 's' })
    expect(names(bar())).toContain('Handrail: Right')
    open(barHouse(), { kind: 'stair', id: 's' })
    expect(names(bar())).toContain('Handrail: None')
    open(barHouse(), { kind: 'railing', id: 'r' })
    expect(bar()).not.toContain('Handrail:')
  })

  it('shows what is locked and hidden, and still has all there is to do with it', () => {
    open(barHouse(), { kind: 'railing', id: 'r' })
    expect(bar()).not.toContain('aria-pressed="true"')
    const selected = [...useUI.getState().selected]
    setLocked(selected, true)
    setHidden(selected, true)
    useUI.setState({ selected, selection: selected[0] })
    expect(names(bar())).toEqual(expect.arrayContaining(ICONS))
    expect(bar().match(/aria-pressed="true"/g)).toHaveLength(2)
  })

  it('turns nothing that turns with another', () => {
    open(followedHouse(), ...FOLLOWING)
    expect(bar()).toMatch(/aria-label="Turn left"[^>]*disabled/)
  })

  it('says under it why a stair is red, and that points are shown', () => {
    open(barHouse(), { kind: 'stair', id: 's' })
    expect(bar()).not.toMatch(/bar-problem|Edit mode/)
    const plaster = { kind: 'plaster' as const, color: 'chalk' as const }
    useHouse.getState().commit('Wall', (draft) => {
      draft.walls.w = { id: 'w', levelId: draft.levels[0].id, a: { x: -2, z: -6 }, b: { x: -2, z: -2 }, bulge: 0, finish: { left: plaster, right: plaster } }
    })
    useUI.setState({ editing: true })
    expect(bar()).toContain(STAIR_THROUGH_WALL)
    expect(bar()).toContain('Edit mode · Tab to leave')
  })
})

describe('the small picture', () => {
  it('is of how the thing looks, and opens the pictures to change that', () => {
    open(barHouse({ stair: { style: 'glass' } }), { kind: 'stair', id: 's' })
    expect(names(bar())).toContain('Glass. Change this stair')
    open(barHouse(), { kind: 'railing', id: 'r' })
    expect(names(bar())).toContain('Plain bars. Change this railing')
    open(barHouse({ hole: { railing: false } }), { kind: 'void', id: 'v' })
    expect(names(bar())).toContain('None. Change this opening')
  })

  it('changes nothing of what follows another part', () => {
    open(followedHouse(), ...FOLLOWING)
    expect(bar()).toMatch(/aria-label="Screen. It follows another part[^"]*"[^>]*disabled/)
  })
})

describe('what goes with the bar', () => {
  const [stair, railing] = [{ kind: 'stair', id: 's' }, { kind: 'railing', id: 'r' }] as const

  it('More does, and the pictures to change it, when parts that followed another together are let go', () => {
    open(followedHouse(), ...FOLLOWING)
    setMore(true)
    useBar.setState({ strip: { mode: 'change', kind: 'railing' } })
    unlink('F')
    expect(barThing()).toMatchObject({ kind: 'railing', count: 3, ids: ['x', 'y', 'z'] })
    expect(useBar.getState()).toMatchObject({ more: false, strip: null, menu: null })
  })

  it('a picker does when its swatch goes, and stays while it is there', () => {
    open(barHouse(), railing)
    setRailingLook('r', 'classic')
    setMenu('frame')
    useHouse.getState().undo()
    expect(useBar.getState().menu).toBe('frame')
    useHouse.getState().redo()
    setMenu('wood')
    useHouse.getState().undo()
    expect(useBar.getState().menu).toBeNull()
  })

  it('all of it does when another house is loaded, and nothing in that one was just placed', () => {
    open(barHouse())
    useUI.getState().setTool('stair')
    useHouse.getState().load(barHouse())
    expect(useBar.getState().strip).toBeNull()
    useBar.setState({ strip: { mode: 'new', kind: 'stair' } })
    useUI.getState().setTool('select')
    useUI.getState().setSelection(stair)
    expect(useBar.getState().strip).toBeNull()
    setMore(true)
    setMenu('handrail')
    useHouse.getState().load(barHouse())
    expect(useBar.getState()).toMatchObject({ more: false, menu: null })
  })
})

describe('Esc', () => {
  it('closes an open list, and only then is the selection’s', () => {
    setMenu('handrail')
    expect(pressEscape(false)).toBe(true)
    expect(useBar.getState().menu).toBeNull()
    expect(pressEscape(false)).toBe(false)
  })
})
