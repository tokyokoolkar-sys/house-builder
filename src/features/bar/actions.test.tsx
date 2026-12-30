// What can be done with anything that is selected (SPEC v9 Q8, v12 rules 1 and 5, v14 rule 1, v20 20c): the icons of the bar, the end of More,
// and the buttons that stand for a finger's missing keys.
import { createElement } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { insertClip, QUARTER_ONLY } from '../../core/group'
import { cancelPlacing, selectedClip, usePlacing } from '../../core/groupActions'
import { useStickyKeys } from '../../core/stickyKeys'
import { useHouse } from '../../core/store'
import { subscribeToolKey, type ToolKey } from '../../core/toolKeys'
import type { Selection, Stair } from '../../core/types'
import { useUI } from '../../core/ui'
import { newFurniture } from '../furniture/furnitureKinds'
import { addPoint, clearPoints } from '../railings/railingDraft'
import { addOpening, docWith } from '../walls/testDocs'
import { setMore, takePart } from './barStore'
import { More } from './More'
import { SelectionBar } from './SelectionBar'
import { press } from './settingsButtons'
import { Strip } from './Strip'
import { markup, names } from './testBar'

vi.mock('react', async (real) => (await import('./settingsHooks')).watchedReact(await real()))
vi.mock('react/jsx-dev-runtime', async (real) => (await import('./settingsHooks')).watchedElements(await real()))

const buttons = (html: string) => [...html.matchAll(/<button([^>]*)>([^<]*)<\/button>/g)].map(([, attributes, text]) => ({ attributes, text }))
const bar = () => markup(<SelectionBar />)
/** The attributes of the bar's button of that name. */
const icon = (name: string) => new RegExp(`<button([^>]*aria-label="${name}"[^>]*)>`).exec(bar())?.[1]

const wallA: Selection = { kind: 'wall', id: 'a' }
const wallB: Selection = { kind: 'wall', id: 'b' }
const door: Selection = { kind: 'opening', id: 'door' }
const run = (name: string) => press(createElement(SelectionBar), name)
const house = () => useHouse.getState()

beforeEach(() => {
  // Two 4 m walls 4 m apart, a door in the first.
  house().load(addOpening(docWith({ a: [0, 0, 4, 0], b: [0, 4, 4, 4] }), 'door', 'a', 2))
  useUI.setState({ tool: 'select', editing: false, activeLevelId: 'ground', toasts: [] })
  useUI.getState().setSelected([wallA])
})
afterEach(() => {
  cancelPlacing()
  clearPoints()
  useUI.getState().setTool('select')
  useStickyKeys.getState().setAdd(false)
})

describe('the icons of the bar', () => {
  it('are turn left, turn right, duplicate, delete, hide and lock, in that order, and More ends with repeat, save as part and add', () => {
    expect(names(bar()).filter((name) => ['Turn left', 'Turn right', 'Duplicate', 'Delete', 'Hide', 'Lock'].includes(name))).toEqual(['Turn left', 'Turn right', 'Duplicate', 'Delete', 'Hide', 'Lock'])
    for (const name of ['Turn left', 'Turn right', 'Duplicate', 'Delete', 'Hide', 'Lock']) expect(icon(name), name).not.toContain('disabled')
    setMore(true)
    expect(buttons(markup(<More />)).slice(-3).map(({ text }) => text)).toEqual(['Repeat', 'Save as part', 'Add to selection'])
  })

  it('turns right clockwise seen from above (+x toward +z), and left back, one commit each', () => {
    run('Turn right')
    // About the wall's middle (2, 0): it now runs along z.
    expect(house().doc.walls.a).toMatchObject({ a: { x: 2, z: -2 }, b: { x: 2, z: 2 } })
    run('Turn left')
    expect(house().doc.walls.a).toMatchObject({ a: { x: 0, z: 0 }, b: { x: 4, z: 0 } })
    expect(house().past.map((e) => e.label)).toEqual(['Rotate 1 object', 'Rotate 1 object'])
  })

  it('turns a group about its footprint, and says why when it cannot', () => {
    useUI.getState().setSelected([wallA, wallB])
    run('Turn left')
    expect(house().past).toHaveLength(1)
    // Walls at the lot's edge would turn off it.
    house().load(docWith({ e: [11, -4, 11, 4] }))
    useUI.getState().setSelected([{ kind: 'wall', id: 'e' }])
    const before = house().doc
    run('Turn right')
    expect(house().doc).toBe(before)
    expect(useUI.getState().toasts).toHaveLength(1)
  })

  describe('a stair', () => {
    const stair: Stair = { id: 's', levelId: 'ground', at: { x: 0, z: 0 }, dir: 0, width: 1, finish: { kind: 'wood', color: '#be9060' } }
    beforeEach(() => {
      const doc = docWith({})
      // A climb of 3 m (the level and its slab): 16 treads, 4.48 m from the foot, so the footprint's middle is (2.24, 0).
      doc.levels[0].height = 2.8
      doc.stairs.s = structuredClone(stair)
      doc.columns.c = { id: 'c', levelId: 'ground', at: { x: 2, z: 3 }, section: 'round', width: 0.2, height: 2.8, finish: { kind: 'metal', color: '#6e757d' } }
      house().load(doc)
    })

    it('turns about the middle of its footprint, not its foot, and back', () => {
      useUI.getState().setSelected([{ kind: 'stair', id: 's' }])
      run('Turn right')
      expect(house().doc.stairs.s).toMatchObject({ at: { x: 2.24, z: -2.24 }, dir: 1 })
      run('Turn left')
      expect(house().doc.stairs.s).toMatchObject({ at: { x: 0, z: 0 }, dir: 0 })
    })

    it('turns with a column about the middle of both footprints, in quarter turns', () => {
      useUI.getState().setSelected([{ kind: 'stair', id: 's' }, { kind: 'column', id: 'c' }])
      // The stair reaches x 0..4.48 and z -0.5..0.5, the column stands at (2, 3): the middle is (2.24, 1.25).
      run('Turn right')
      expect(house().doc.stairs.s).toMatchObject({ at: { x: 3.49, z: -0.99 }, dir: 1 })
      expect(house().doc.columns.c.at).toEqual({ x: 0.49, z: 1.01 })
      expect(insertClip(house().doc, selectedClip().clip, { centre: { x: 0, z: 0 }, angle: Math.PI / 4 }, { replace: true })).toEqual({ error: QUARTER_ONLY })
    })
  })

  it('duplicates as Ctrl+D does, a ghost to place on the active level, and deletes as Del does', () => {
    run('Duplicate')
    expect(usePlacing.getState().placing).toMatchObject({ verb: 'Duplicate', levels: { ground: 'ground' } })
    expect(usePlacing.getState().placing?.clip.walls).toHaveLength(1)
    cancelPlacing()
    run('Delete')
    expect(house().doc.walls.a).toBeUndefined()
    expect(house().doc.walls.b).toBeDefined()
  })

  it('offers a lone door no turn, and duplicates it as Ctrl+D does, through the opening tool', () => {
    useUI.getState().setSelected([door])
    expect([run('Turn left'), run('Turn right')]).toEqual([false, false])
    run('Duplicate')
    expect(useUI.getState().tool).toBe('opening')
    expect(usePlacing.getState().placing).toBeNull()
  })
})

const chair: Selection = { kind: 'furniture', id: 'c' }
const withChair = () => {
  const doc = structuredClone(house().doc)
  doc.furniture.c = newFurniture('armchair', { x: 0, z: 0 }, 'ground', 0, 'c')
  house().load(doc)
}

describe('the bar and More of a thing', () => {
  beforeEach(() => {
    withChair()
    useUI.getState().setSelected([chair])
  })

  it('a selected object has its bar (SPEC v57 rule 19)', () => {
    expect(bar()).toContain('<strong class="bar-name">Armchair</strong>')
  })

  it('gives a room no turn, duplicate or delete in More; only a disabled Repeat that says why, and Save as part (v12)', () => {
    house().load(docWith({ n: [-2, -2, 2, -2], e: [2, -2, 2, 2], s: [2, 2, -2, 2], w: [-2, 2, -2, -2] }))
    useUI.getState().setSelection({ kind: 'room', id: 'x', levelId: 'ground', at: { x: 0, z: 0 } })
    setMore(true)
    const row = buttons(markup(<More />)).filter((b) => ['↺', '↻', 'Duplicate', 'Delete', 'Repeat', 'Save as part'].includes(b.text))
    expect(row.map((b) => b.text)).toEqual(['Repeat', 'Save as part'])
    expect(row[0].attributes).toContain('disabled')
    expect(row[0].attributes).toContain("title=\"A room can&#x27;t be repeated: repeat its walls\"")
  })

  it('several have the same icons and the two mirrors', () => {
    useUI.getState().setSelected([wallA, chair])
    const html = bar()
    expect(html).toContain('<strong class="bar-name">2 things</strong>')
    expect(names(html)).toEqual(['Turn left', 'Turn right', 'Mirror left to right', 'Mirror front to back', 'Duplicate', 'Delete', 'Hide', 'Lock', 'More'])
  })

  it('the bar says that edit mode is on', () => {
    expect(bar()).not.toContain('Edit mode')
    useUI.getState().setEditing(true)
    expect(bar()).toContain('Edit mode · Tab to leave')
    useUI.getState().setSelected([wallA, chair])
    expect(bar()).toContain('Edit mode · Tab to leave')
    useUI.getState().setSelected([])
    // v57 (SPEC v57 rule 5): with nothing selected the line in the strip's place says it.
    expect([bar(), markup(<Strip />).includes('Edit mode · Tab to leave')]).toEqual(['', true])
  })
})

describe('Hide and Lock (SPEC v14 rule 1)', () => {
  it('say their key, and a room has neither', () => {
    expect(icon('Hide')).toContain('title="Hide (H)"')
    expect(icon('Lock')).toContain('title="Lock (L)"')
    house().load(docWith({ n: [-2, -2, 2, -2], e: [2, -2, 2, 2], s: [2, 2, -2, 2], w: [-2, 2, -2, -2] }))
    useUI.getState().setSelection({ kind: 'room', id: 'x', levelId: 'ground', at: { x: 0, z: 0 } })
    expect([icon('Hide'), icon('Lock')]).toEqual([undefined, undefined])
  })

  it('Hide hides a selected wall in one commit and clears the selection', () => {
    const before = house().past.length
    run('Hide')
    expect(house().doc.walls.a.hidden).toBe(true)
    expect(house().past).toHaveLength(before + 1)
    expect(useUI.getState().selected).toEqual([])
  })

  it('are lit while all that is selected is hidden, or locked', () => {
    expect([icon('Hide'), icon('Lock')].map((one) => one?.includes('aria-pressed="false"'))).toEqual([true, true])
    const { doc } = house()
    house().load({ ...doc, walls: { ...doc.walls, a: { ...doc.walls.a, hidden: true, locked: true } } })
    useUI.setState({ selected: [wallA], selection: wallA })
    expect([icon('Hide'), icon('Lock')].map((one) => one?.includes('aria-pressed="true"'))).toEqual([true, true])
  })
})

describe('what a finger has no key for (SPEC v20 20c, v57 rule 12)', () => {
  const heard = (...keys: ToolKey[]) => {
    const list: string[] = []
    const stops = keys.map((key) => subscribeToolKey(key, () => void list.push(key)))
    return { list, stop: () => stops.forEach((stop) => stop()) }
  }

  it('Turn stands in the strip of a door, a window and a piece of furniture, once, and is their R', () => {
    for (const part of ['door', 'window', 'furniture'] as const) {
      takePart(part)
      const strip = markup(<Strip />)
      expect(names(strip).filter((name) => name === 'Turn'), part).toHaveLength(1)
      expect(strip).toContain('title="Turn (R)"')
      const { list, stop } = heard('R')
      press(createElement(Strip), 'Turn')
      stop()
      expect(list, part).toEqual(['R'])
    }
  })

  it('Done, Back and Cancel stand there once something is begun, and are Enter, Backspace and Escape', () => {
    takePart('railing')
    expect(names(markup(<Strip />))).not.toContain('Done')
    addPoint({ x: 0, z: 0 })
    const { list, stop } = heard('Enter', 'Backspace', 'Escape')
    for (const name of ['Done', 'Back', 'Cancel']) press(createElement(Strip), name)
    stop()
    expect(list).toEqual(['Enter', 'Backspace', 'Escape'])
  })

  it('Add to selection stands at the end of More, and stays on until it is pressed again', () => {
    setMore(true)
    press(createElement(More), 'Add to selection')
    expect(useStickyKeys.getState().add).toBe(true)
    press(createElement(More), 'Add to selection')
    expect(useStickyKeys.getState().add).toBe(false)
  })

  it('Cancel placing is in the bar only while a copy waits to be placed', () => {
    expect(names(bar())).not.toContain('Cancel placing')
    run('Duplicate')
    expect(names(bar())).toContain('Cancel placing')
    run('Cancel placing')
    expect(usePlacing.getState().placing).toBeNull()
    expect(names(bar())).not.toContain('Cancel placing')
  })
})
