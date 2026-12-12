// Hide and lock (SPEC v14 rule 2): what follows a hidden or locked object, the commits, and the selection filter.
import { beforeEach, describe, expect, it } from 'vitest'
import { addOpening, docWith } from '../features/walls/testDocs'
import './pick'
import { useHouse } from './store'
import type { FreeShape, HouseDoc } from './types'
import { useUI } from './ui'
import { houseView } from './view'
import { virtualId } from './virtual'
import { copyText, selectAll } from './clipboard'
import { parseDoc } from './save'
import { isHidden, isLocked, clearFlags, listFlagged, setHidden, setLocked, toggleHidden } from './visibility'
import { boxSelection } from '../scene/group/boxSelect'
import type { Selection } from './types'

const shape: FreeShape = {
  id: 'sh',
  levelId: 'ground',
  kind: 'box',
  mode: 'solid',
  at: { x: 1, z: 0 },
  lift: 1,
  size: { x: 0.5, y: 0.5, z: 0.5 },
  rotation: { yaw: 0, pitch: 0, roll: 0 },
  finish: { kind: 'plaster', color: 'chalk' },
  attach: { wallId: 'w1', offset: 1, side: 'left' },
}

/** A square room; a door in w1 and a shape on it; w3 repeated twice along x. */
function house(): HouseDoc {
  const doc = docWith({ w1: [0, 0, 4, 0], w2: [4, 0, 4, 4], w3: [4, 4, 0, 4], w4: [0, 4, 0, 0] })
  addOpening(doc, 'o1', 'w1', 2)
  doc.shapes.sh = structuredClone(shape)
  doc.repeats.r = { id: 'r', members: [{ kind: 'wall', id: 'w3' }], along: { x: 6, y: 0, z: 0 }, count: 2 }
  return doc
}
const doc = () => useHouse.getState().doc

beforeEach(() => {
  useHouse.getState().load(house())
  useUI.setState({ tool: 'select', viewing: null, selection: null, selected: [] })
})

describe('isHidden and isLocked', () => {
  it('reads the object’s own flag', () => {
    const d = house()
    expect(isHidden(d, 'wall', d.walls.w1)).toBe(false)
    d.walls.w1.hidden = true
    expect(isHidden(d, 'wall', d.walls.w1)).toBe(true)
    expect(isLocked(d, 'wall', d.walls.w1)).toBe(false)
  })

  it('hides a repeat’s member and its copies with the repeat', () => {
    const d = house()
    d.repeats.r.hidden = true
    const view = houseView(d)
    const copy = view.walls[virtualId('r', 1, 0, 'w3')]
    expect(copy).toBeDefined()
    expect(isHidden(d, 'wall', d.walls.w3)).toBe(true)
    expect(isHidden(view, 'wall', copy)).toBe(true)
    expect(isHidden(view, 'wall', view.walls.w2)).toBe(false)
  })

  it('has a copy follow its member', () => {
    const d = house()
    d.walls.w3.locked = true
    const view = houseView(d)
    expect(isLocked(view, 'wall', view.walls[virtualId('r', 1, 0, 'w3')])).toBe(true)
  })

  it('has an opening and an attached shape follow their wall', () => {
    const d = house()
    d.walls.w1.hidden = true
    expect(isHidden(d, 'opening', d.openings.o1)).toBe(true)
    expect(isHidden(d, 'shape', d.shapes.sh)).toBe(true)
    expect(isLocked(d, 'opening', d.openings.o1)).toBe(false)
  })
})

describe('setHidden and setLocked', () => {
  it('hides the selection in one commit and lets go of it; undo brings it back', () => {
    useUI.getState().setSelected([{ kind: 'wall', id: 'w1' }, { kind: 'wall', id: 'w2' }])
    setHidden([{ kind: 'wall', id: 'w1' }], true)
    expect(doc().walls.w1.hidden).toBe(true)
    expect(useHouse.getState().past.map((entry) => entry.label)).toEqual(['Hide'])
    expect(useUI.getState().selected).toEqual([{ kind: 'wall', id: 'w2' }])
    useHouse.getState().undo()
    expect(Object.hasOwn(doc().walls.w1, 'hidden')).toBe(false)
  })

  it('shows again by deleting the field, as "Show"', () => {
    setHidden([{ kind: 'wall', id: 'w1' }], true)
    setHidden([{ kind: 'wall', id: 'w1' }], false)
    expect(Object.hasOwn(doc().walls.w1, 'hidden')).toBe(false)
    expect(useHouse.getState().past.at(-1)?.label).toBe('Show')
  })

  it('sets a repeat’s flag for its member or copy (Q21)', () => {
    setLocked([{ kind: 'wall', id: virtualId('r', 1, 0, 'w3') }], true)
    expect(doc().repeats.r.locked).toBe(true)
    expect(Object.hasOwn(doc().walls.w3, 'locked')).toBe(false)
    expect(useHouse.getState().past.at(-1)?.label).toBe('Lock')
  })

  it('toggles: hides all unless all are hidden, then shows all', () => {
    setHidden([{ kind: 'wall', id: 'w1' }], true)
    // A hidden wall is still selectable (only locked ones are not), as the list of hidden things will need.
    useUI.setState({ selected: [{ kind: 'wall', id: 'w1' }, { kind: 'wall', id: 'w2' }], selection: null })
    toggleHidden()
    expect([doc().walls.w1.hidden, doc().walls.w2.hidden]).toEqual([true, true])
    useUI.setState({ selected: [{ kind: 'wall', id: 'w1' }, { kind: 'wall', id: 'w2' }], selection: null })
    toggleHidden()
    expect([Object.hasOwn(doc().walls.w1, 'hidden'), Object.hasOwn(doc().walls.w2, 'hidden')]).toEqual([false, false])
    expect(useHouse.getState().past.map((entry) => entry.label)).toEqual(['Hide', 'Hide', 'Show'])
  })
})

describe('the selection skips locked objects', () => {
  it('leaves the selection empty when a locked wall is clicked', () => {
    setLocked([{ kind: 'wall', id: 'w1' }], true)
    useUI.getState().setSelection({ kind: 'wall', id: 'w1' })
    expect(useUI.getState().selection).toBeNull()
    expect(useUI.getState().selected).toEqual([])
  })

  it('keeps the unlocked ones of a group', () => {
    setLocked([{ kind: 'wall', id: 'w1' }], true)
    useUI.getState().setSelected([{ kind: 'wall', id: 'w1' }, { kind: 'wall', id: 'w2' }])
    expect(useUI.getState().selected).toEqual([{ kind: 'wall', id: 'w2' }])
  })

  it('drops an opening in a locked wall, and a locked repeat picked by its member', () => {
    setLocked([{ kind: 'wall', id: 'w1' }, { kind: 'repeat', id: 'r' }], true)
    useUI.getState().setSelection({ kind: 'opening', id: 'o1' })
    expect(useUI.getState().selection).toBeNull()
    useUI.getState().setSelection({ kind: 'wall', id: 'w3' })
    expect(useUI.getState().selection).toBeNull()
    useUI.getState().setSelection({ kind: 'wall', id: 'w2' })
    expect(useUI.getState().selection).toEqual({ kind: 'wall', id: 'w2' })
  })
})

/** Looking straight down: 10 px a metre. */
const down = ({ x, z }: { x: number; z: number }) => ({ x: x * 10, y: z * 10 })
const ids = () => useUI.getState().selected.map((one) => one.id)

describe('hidden and locked in the selection, the lot, undo and save (SPEC v14 rules 2, 3, 4, 8, 15)', () => {
  it('a hidden wall cannot be selected', () => {
    setHidden([{ kind: 'wall', id: 'w1' }], true)
    useUI.getState().setSelection({ kind: 'wall', id: 'w1' })
    expect(useUI.getState().selected).toEqual([])
    expect(useUI.getState().selection).toBeNull()
  })

  it('box select takes neither a hidden nor a locked wall', () => {
    setHidden([{ kind: 'wall', id: 'w1' }], true)
    setLocked([{ kind: 'wall', id: 'w2' }], true)
    const found = boxSelection(doc(), 'ground', { left: -5, top: -5, right: 50, bottom: 50 }, down)
    expect(found.length).toBeGreaterThan(0)
    expect(found.map((one) => one.id)).not.toContain('w1')
    expect(found.map((one) => one.id)).not.toContain('w2')
    useUI.getState().setSelected(found)
    expect(ids()).not.toContain('w1')
    expect(ids()).not.toContain('w2')
    expect(useUI.getState().selected.length).toBe(found.length)
  })

  it('select all skips a hidden and a locked wall', () => {
    setHidden([{ kind: 'wall', id: 'w1' }], true)
    setLocked([{ kind: 'wall', id: 'w2' }], true)
    selectAll()
    expect(ids()).not.toContain('w1')
    expect(ids()).not.toContain('w2')
    expect(ids()).toContain('w4')
  })

  it('copying a group that holds a locked member copies it without that member', () => {
    setLocked([{ kind: 'wall', id: 'w4' }], true)
    const picked: Selection[] = [{ kind: 'wall', id: 'w1' }, { kind: 'wall', id: 'w4' }]
    useUI.getState().setSelected(picked)
    expect(ids()).toEqual(['w1'])
    expect(copyText(doc(), useUI.getState().selected)?.text).toBe(copyText(doc(), [{ kind: 'wall', id: 'w1' }])?.text)
  })

  it('undo and redo re-check the selection: a wall locked by redo lets go', () => {
    setLocked([{ kind: 'wall', id: 'w2' }], true)
    useHouse.getState().undo()
    useUI.getState().setSelection({ kind: 'wall', id: 'w2' })
    expect(ids()).toEqual(['w2'])
    useHouse.getState().redo()
    expect(useUI.getState().selected).toEqual([])
    expect(useUI.getState().selection).toBeNull()
  })

  it('clear the lot keeps a locked column and a locked window with its wall, and says so', () => {
    const d = addOpening(docWith({ a: [0, 0, 4, 0], b: [0, 4, 4, 4] }), 'door', 'a', 2)
    d.openings.door.locked = true
    d.columns.c = { id: 'c', levelId: 'ground', at: { x: 2, z: 3 }, section: 'round', width: 0.2, height: 2.8, finish: { kind: 'metal', color: '#6e757d' }, locked: true } as never
    useHouse.getState().load(d)
    expect(useHouse.getState().clearLot()).toBe(true)
    const after = doc()
    expect(Object.keys(after.walls)).toEqual(['a'])
    expect(Object.keys(after.openings)).toEqual(['door'])
    expect(Object.keys(after.columns)).toEqual(['c'])
    expect(JSON.stringify(useUI.getState().toasts)).toContain('Locked objects were kept')
  })

  it('clear the lot with nothing locked clears everything and says nothing about it', () => {
    useUI.setState({ toasts: [] })
    expect(useHouse.getState().clearLot()).toBe(true)
    expect(doc().walls).toEqual({})
    expect(JSON.stringify(useUI.getState().toasts)).not.toContain('Locked objects were kept')
  })

  it('the list holds each hidden or locked object, sorted by level and then kind, repeats last', () => {
    setHidden([{ kind: 'wall', id: 'w1' }], true)
    setLocked([{ kind: 'wall', id: 'w2' }], true)
    setHidden([{ kind: 'shape', id: 'sh' }], true)
    setHidden([{ kind: 'wall', id: 'w3' }], true)
    expect(listFlagged(doc()).map((row) => row.label)).toEqual(['Wall · Ground', 'Wall · Ground', 'Solid · Ground', 'Repeat · Ground'])
    expect(listFlagged(doc())[0]).toMatchObject({ hidden: true, locked: false })
    expect(listFlagged(doc())[1]).toMatchObject({ hidden: false, locked: true })
  })

  it('Show all is one commit, and undo brings the hidden walls back', () => {
    setHidden([{ kind: 'wall', id: 'w1' }], true)
    setHidden([{ kind: 'shape', id: 'sh' }], true)
    const before = useHouse.getState().past.length
    clearFlags(
      listFlagged(doc()).filter((row) => row.hidden).map((row) => row.selection),
      'hidden',
      'Show all',
    )
    expect(useHouse.getState().past).toHaveLength(before + 1)
    expect(useHouse.getState().past.at(-1)?.label).toBe('Show all')
    expect(doc().walls.w1.hidden).toBeUndefined()
    expect(doc().shapes.sh.hidden).toBeUndefined()
    useHouse.getState().undo()
    expect(doc().walls.w1.hidden).toBe(true)
    expect(doc().shapes.sh.hidden).toBe(true)
  })

  it('a Show on one line clears that flag only', () => {
    setHidden([{ kind: 'wall', id: 'w1' }], true)
    setLocked([{ kind: 'wall', id: 'w1' }], true)
    clearFlags([{ kind: 'wall', id: 'w1' }], 'hidden', 'Show')
    expect(doc().walls.w1.hidden).toBeUndefined()
    expect(doc().walls.w1.locked).toBe(true)
  })

  it('a save round trip reloads a hidden and a locked wall as hidden and locked', () => {
    setHidden([{ kind: 'wall', id: 'w1' }], true)
    setLocked([{ kind: 'wall', id: 'w2' }], true)
    const back = parseDoc(JSON.stringify(doc()))
    expect(back).not.toBeInstanceOf(Error)
    const walls = (back as HouseDoc).walls
    expect(walls.w1.hidden).toBe(true)
    expect(walls.w1.locked).toBeUndefined()
    expect(walls.w2.locked).toBe(true)
    expect(walls.w2.hidden).toBeUndefined()
  })
})
