import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { emptyDoc } from './doc'
import { handleClipboard, handleKeyDown, handleRightClick } from './keyboard'
import { cancelPlacing, usePlacing } from './groupActions'
import { useHouse } from './store'
import { subscribeToolKey, subscribeTypedKey } from './toolKeys'
import { useUI } from './ui'
import { chooseCameraMode } from '../features/view/cameraMode'
import { leaveView } from '../features/view/view'
import { closeStrip, useBar } from '../features/bar/barStore'
import { enterBar } from '../features/bar/enterBar'

// It looks for the bar on the page, which there is none of here (enterBar.test).
vi.mock('../features/bar/enterBar', () => ({ enterBar: vi.fn() }))

function press(key: string, extra: Partial<Parameters<typeof handleKeyDown>[0]> = {}) {
  const event = {
    key,
    ctrlKey: false,
    metaKey: false,
    shiftKey: false,
    altKey: false,
    repeat: false,
    target: null,
    preventDefault: vi.fn(),
    ...extra,
  }
  handleKeyDown(event)
  return event
}
const element = (tagName: string, more: object = {}) => ({
  target: { tagName, ...more } as unknown as EventTarget,
})
const floors = () => useHouse.getState().doc.floors
let unsubscribe = () => {}

beforeEach(() => {
  const doc = emptyDoc()
  const nodes = [
    { x: 0, z: 0 },
    { x: 1, z: 0 },
    { x: 1, z: 1 },
    { x: 0, z: 1 },
  ]
  doc.floors.f = {
    id: 'f',
    levelId: 'ground',
    nodes,
    finish: { kind: 'oak', color: '#be9060' },
    height: 0,
    sideFinish: { kind: 'plaster', color: 'chalk' },
  }
  doc.floors.g = {
    id: 'g',
    levelId: 'ground',
    nodes,
    finish: { kind: 'oak', color: '#be9060' },
    height: 0,
    sideFinish: { kind: 'plaster', color: 'chalk' },
  }
  useHouse.getState().load(doc)
  useUI.setState({
    tool: 'select',
    editing: false,
    selection: { kind: 'floor', id: 'g' },
    hoveredNode: null,
    toasts: [],
    cameraMode: 'orbit',
    elevationSide: 0,
  })
})
afterEach(() => unsubscribe())

describe('Delete key precedence', () => {
  it('lets a tool with an in-progress shape take Backspace', () => {
    useUI.setState({ hoveredNode: { kind: 'floor', id: 'f', index: 0 } })
    const handler = vi.fn(() => true)
    unsubscribe = subscribeToolKey('Backspace', handler)
    press('Backspace')
    expect(handler).toHaveBeenCalledOnce()
    expect(floors().f.nodes).toHaveLength(4)
    expect(useHouse.getState().canUndo).toBe(false)
  })

  it.each(['Delete', 'Backspace'])('%s deletes the hovered node before the selection', (key) => {
    unsubscribe = subscribeToolKey('Backspace', () => false)
    useUI.setState({ hoveredNode: { kind: 'floor', id: 'f', index: 0 } })
    press(key)
    expect(floors().f.nodes).toHaveLength(3)
    expect(floors().g).toBeDefined()
  })

  it('deletes the selection when no node is hovered', () => {
    press('Delete')
    expect(floors().g).toBeUndefined()
  })
})

describe('shortcuts', () => {
  it('switches tools with 1 to 9, and 0 for the tenth', () => {
    press('7')
    expect(useUI.getState().tool).toBe('paint')
    press('8')
    expect(useUI.getState().tool).toBe('column')
    press('2')
    expect(useUI.getState().tool).toBe('wall')
    press('9')
    expect(useUI.getState().tool).toBe('stair')
    press('0')
    expect(useUI.getState().tool).toBe('shape')
  })

  it('v18: picks the furniture tool with F', () => {
    press('f')
    expect(useUI.getState().tool).toBe('furniture')
    press('F', { shiftKey: true })
    expect(useUI.getState().tool).toBe('furniture')
  })

  it('undoes with Ctrl+Z and redoes with Ctrl+Y or Ctrl+Shift+Z', () => {
    useHouse.getState().deleteSelection()
    const present = () => floors().g !== undefined
    press('z', { ctrlKey: true })
    expect(present()).toBe(true)
    press('y', { ctrlKey: true })
    expect(present()).toBe(false)
    press('z', { ctrlKey: true })
    press('Z', { ctrlKey: true, shiftKey: true })
    expect(present()).toBe(false)
  })

  it('toggles Plan with T, cycles cutaway with C and toggles blur with B', () => {
    useUI.setState({ cameraMode: 'orbit', cutaway: 'up', focusBlur: true })
    press('t')
    press('c')
    press('b')
    const { cameraMode, cutaway, focusBlur } = useUI.getState()
    expect([cameraMode, cutaway, focusBlur]).toEqual(['plan', 'roofOff', false])
    press('c')
    expect(useUI.getState().cutaway).toBe('cutaway')
    press('c')
    press('c')
    expect(useUI.getState().cutaway).toBe('up')
  })

  it('switches levels with PageUp and PageDown, keeping the page from scrolling', () => {
    const doc = structuredClone(useHouse.getState().doc)
    doc.levels.push({ id: 'l1', height: 3 })
    useHouse.getState().load(doc)
    useUI.setState({ activeLevelId: 'ground' })
    const up = press('PageUp')
    expect(useUI.getState().activeLevelId).toBe('l1')
    expect(up.preventDefault).toHaveBeenCalled()
    press('PageUp')
    expect(useUI.getState().activeLevelId).toBe('l1')
    press('PageDown')
    expect(useUI.getState().activeLevelId).toBe('ground')
  })

  it('leaves browser shortcuts such as Ctrl+C and held toggles alone', () => {
    useUI.setState({ cutaway: 'up' })
    const event = press('c', { ctrlKey: true })
    press('c', { repeat: true })
    expect(useUI.getState().cutaway).toBe('up')
    expect(event.preventDefault).not.toHaveBeenCalled()
  })

  it.each([
    ['an input', element('INPUT')],
    ['a textarea', element('TEXTAREA')],
    ['contenteditable', element('DIV', { isContentEditable: true })],
  ])('ignores keys typed into %s', (_name, target) => {
    press('2', target)
    press('Delete', target)
    expect(useUI.getState().tool).toBe('select')
    expect(floors().g).toBeDefined()
  })

  it('passes Escape, Enter and R to the active tool', () => {
    // The select tool keeps R for turning (SPEC v9 Q8).
    useUI.setState({ tool: 'opening' })
    const seen: string[] = []
    const offs = (['Escape', 'Enter', 'R'] as const).map((k) => subscribeToolKey(k, () => void seen.push(k)))
    unsubscribe = () => offs.forEach((off) => off())
    press('Escape')
    press('Enter')
    press('r')
    expect(seen).toEqual(['Escape', 'Enter', 'R'])
  })

  it('Escape is heard from what one does not type in, and other keys are not (SPEC v55 rule 51)', () => {
    const handler = vi.fn(() => true)
    unsubscribe = subscribeToolKey('Escape', handler)
    for (const type of ['color', 'range', 'checkbox', 'radio']) press('Escape', element('INPUT', { type }))
    expect(handler).toHaveBeenCalledTimes(4)
    press('Escape', element('INPUT', { type: 'text' }))
    press('Escape', element('INPUT', { type: 'search' }))
    press('Escape', element('TEXTAREA'))
    expect(handler).toHaveBeenCalledTimes(4)
    press('2', element('INPUT', { type: 'range' }))
    expect(useUI.getState().tool).toBe('select')
  })

  describe('Enter goes to the bar or the strip', () => {
    const pressed = (target: Partial<Parameters<typeof handleKeyDown>[0]>) => {
      vi.mocked(enterBar).mockClear()
      press('Enter', target)
      return vi.mocked(enterBar).mock.calls.length
    }

    it.each([['the page', element('BODY')], ['the 3D view', element('CANVAS')], ['its wrapper', element('DIV', { querySelector: () => ({}) })]])('from %s', (_name, target) => {
      expect(pressed(target)).toBe(1)
    })

    it.each([['a drop-down', element('SELECT')], ['a field', element('INPUT')], ['a button', element('BUTTON')], ['the rest of a card', element('SPAN')]])('not from %s', (_name, target) => {
      expect(pressed(target)).toBe(0)
    })

    it('not when something else took it: a curve ended on a face, say', () => {
      unsubscribe = subscribeToolKey('Enter', () => true)
      expect(pressed(element('BODY'))).toBe(0)
    })
  })

  it('9 and N bring back a strip that was closed, as the tool’s button does (SPEC v55 rule 38)', () => {
    press('9')
    expect(useBar.getState().strip).toEqual({ mode: 'new', kind: 'stair' })
    closeStrip()
    press('9')
    expect(useBar.getState().strip).toEqual({ mode: 'new', kind: 'stair' })
    press('n')
    closeStrip()
    press('n')
    expect(useBar.getState().strip).toEqual({ mode: 'new', kind: 'railing' })
  })

  it('leaves Enter to a focused button', () => {
    const handler = vi.fn()
    unsubscribe = subscribeToolKey('Enter', handler)
    press('Enter', element('BUTTON'))
    expect(handler).not.toHaveBeenCalled()
  })
})

describe('right click', () => {
  it('lets a tool with an in-progress shape take back its last point', () => {
    useUI.setState({ hoveredNode: { kind: 'floor', id: 'f', index: 0 } })
    const handler = vi.fn(() => true)
    unsubscribe = subscribeToolKey('Backspace', handler)
    handleRightClick()
    expect(handler).toHaveBeenCalledOnce()
    expect(floors().f.nodes).toHaveLength(4)
  })

  it('removes the hovered point in edit mode when no tool takes it', () => {
    useUI.setState({ editing: true, hoveredNode: { kind: 'floor', id: 'f', index: 0 } })
    handleRightClick()
    expect(floors().f.nodes).toHaveLength(3)
  })

  it('removes no point out of edit mode, where points do not show', () => {
    useUI.setState({ hoveredNode: { kind: 'floor', id: 'f', index: 0 } })
    handleRightClick()
    expect(floors().f.nodes).toHaveLength(4)
    expect(useHouse.getState().canUndo).toBe(false)
  })

  it('never deletes the selection', () => {
    handleRightClick()
    expect(floors().g).toBeDefined()
    expect(useHouse.getState().canUndo).toBe(false)
  })
})

describe('view mode', () => {
  const viewing = () => useUI.getState().viewing !== null
  afterEach(() => leaveView())

  it('is entered and left with V, but not with Ctrl, Alt or from a field', () => {
    press('v', element('INPUT'))
    press('v', { ctrlKey: true })
    press('v', { altKey: true })
    expect(viewing()).toBe(false)
    press('v')
    expect(viewing()).toBe(true)
    press('V', { shiftKey: true })
    expect(viewing()).toBe(false)
  })

  it('is left with Escape, which the active tool never hears', () => {
    const handler = vi.fn()
    press('v')
    unsubscribe = subscribeToolKey('Escape', handler)
    press('Escape')
    expect(viewing()).toBe(false)
    expect(handler).not.toHaveBeenCalled()
    expect(useUI.getState().selection).toEqual({ kind: 'floor', id: 'g' })
  })

  it('is left with a tool key, which then switches tool', () => {
    press('v')
    press('2')
    expect([viewing(), useUI.getState().tool]).toEqual([false, 'wall'])
  })

  it('keeps the selection when the tool key names the tool already in hand', () => {
    press('v')
    press('1')
    expect(useUI.getState().selection).toEqual({ kind: 'floor', id: 'g' })
  })

  it('edits nothing', () => {
    useHouse.getState().deleteSelection()
    useUI.setState({ selection: { kind: 'floor', id: 'f' } })
    const before = useHouse.getState().doc
    const handler = vi.fn()
    press('v')
    const offs = (['Enter', 'R', 'Backspace'] as const).map((key) => subscribeToolKey(key, handler))
    unsubscribe = () => offs.forEach((off) => off())
    for (const key of ['Delete', 'Backspace', 'Enter', 'r']) press(key)
    for (const key of ['z', 'y', 'c', 'x', 'v', 'd', 'a']) press(key, { ctrlKey: true })
    press('Z', { ctrlKey: true, shiftKey: true })
    expect(useHouse.getState().doc).toBe(before)
    expect(useHouse.getState().canUndo).toBe(true)
    expect(handler).not.toHaveBeenCalled()
    expect(usePlacing.getState().placing).toBeNull()
    expect(useUI.getState().selected).toEqual([])
    expect(viewing()).toBe(true)
  })

  it('still toggles blur with B; G does nothing, as view mode shows no grid', () => {
    useUI.setState({ focusBlur: false, gridShown: true })
    press('v')
    for (const key of ['b', 'g']) press(key)
    const { focusBlur, gridShown } = useUI.getState()
    expect([focusBlur, gridShown]).toEqual([true, true])
    expect(viewing()).toBe(true)
  })

  it('leaves for Plan with T (SPEC v14 rule 7)', () => {
    press('v')
    press('t')
    expect(viewing()).toBe(false)
    expect(useUI.getState().cameraMode).toBe('plan')
  })
})

describe('group shortcuts', () => {
  const clipboard = (text = '', target: EventTarget | null = null) => {
    const data = { text }
    const event = {
      target,
      preventDefault: vi.fn(),
      clipboardData: {
        getData: () => data.text,
        setData: (_type: string, next: string) => void (data.text = next),
      } as unknown as DataTransfer,
    }
    return { event, data }
  }
  const placing = () => usePlacing.getState().placing
  afterEach(() => cancelPlacing())

  it('leaves Ctrl+C, X and V to the browser, so that their events fire', () => {
    for (const key of ['c', 'x', 'v']) expect(press(key, { ctrlKey: true }).preventDefault).not.toHaveBeenCalled()
  })

  it('copies, then pastes what was copied', () => {
    const copy = clipboard()
    handleClipboard('copy', copy.event)
    expect(copy.event.preventDefault).toHaveBeenCalled()
    handleClipboard('paste', clipboard(copy.data.text).event)
    expect(placing()?.verb).toBe('Paste')
    expect(placing()?.clip.floors).toHaveLength(1)
  })

  it('cuts in one undo step', () => {
    const cut = clipboard()
    handleClipboard('cut', cut.event)
    expect(cut.data.text).toContain('houseBuilderClip')
    expect(floors().g).toBeUndefined()
    useHouse.getState().undo()
    expect(floors().g).toBeDefined()
  })

  it('never takes over copying inside a field, with nothing selected, or under another tool', () => {
    const typing = clipboard('mine', element('INPUT').target)
    handleClipboard('copy', typing.event)
    useUI.setState({ selection: null })
    const none = clipboard('mine')
    handleClipboard('copy', none.event)
    useUI.setState({ tool: 'wall' })
    const other = clipboard('mine')
    handleClipboard('paste', other.event)
    for (const { event, data } of [typing, none, other]) {
      expect(event.preventDefault).not.toHaveBeenCalled()
      expect(data.text).toBe('mine')
    }
  })

  it('duplicates with Ctrl+D and selects all with Ctrl+A, keeping both from the browser', () => {
    expect(press('d', { ctrlKey: true }).preventDefault).toHaveBeenCalled()
    expect(placing()?.verb).toBe('Duplicate')
    expect(press('a', { metaKey: true }).preventDefault).toHaveBeenCalled()
    expect(useUI.getState().selected).toHaveLength(2)
  })

  it('leaves Ctrl+D with nothing selected and Ctrl+A on an empty lot to the browser', () => {
    useUI.getState().setSelected([])
    expect(press('d', { ctrlKey: true }).preventDefault).not.toHaveBeenCalled()
    expect(placing()).toBeNull()
    useHouse.getState().load(emptyDoc())
    expect(press('a', { ctrlKey: true }).preventDefault).not.toHaveBeenCalled()
  })

  it('cuts only what was copied: a door whose wall is not selected stays', () => {
    const doc = emptyDoc()
    const plaster = { kind: 'plaster', color: 'chalk' } as const
    const finish = { left: plaster, right: plaster }
    doc.walls.w1 = { id: 'w1', levelId: 'ground', a: { x: 0, z: 0 }, b: { x: 4, z: 0 }, bulge: 0, finish }
    doc.walls.w2 = { id: 'w2', levelId: 'ground', a: { x: 0, z: 3 }, b: { x: 4, z: 3 }, bulge: 0, finish }
    doc.openings.d = {
      id: 'd', wallId: 'w2', offset: 2, flip: false, width: 0.9, height: 2.1, sill: 0, fill: 'door', style: 'classic',
      panes: { across: 1, down: 1 }, frame: { kind: 'wood', color: 'ink' }, leaf: { kind: 'painted', color: 'teal' },
    }
    useHouse.getState().load(doc)
    useUI.getState().setSelected([{ kind: 'wall', id: 'w1' }, { kind: 'opening', id: 'd' }])
    handleClipboard('cut', clipboard().event)
    const after = useHouse.getState().doc
    expect(after.walls.w1).toBeUndefined()
    expect(after.openings.d).toBeDefined()
  })

  it.each([['Escape'], ['right click']])('%s drops a group being placed and keeps the selection', (how) => {
    press('d', { ctrlKey: true })
    if (how === 'Escape') press('Escape')
    else handleRightClick()
    expect(placing()).toBeNull()
    expect(useUI.getState().selected).toHaveLength(1)
  })
})

describe('edit mode', () => {
  const editing = () => useUI.getState().editing
  afterEach(() => {
    cancelPlacing()
    leaveView()
  })

  it('is switched on and off with Tab under the select tool, keeping the selection and the focus where it is', () => {
    const first = press('Tab')
    expect(editing()).toBe(true)
    expect(first.preventDefault).toHaveBeenCalled()
    press('Tab', { shiftKey: true })
    expect(editing()).toBe(false)
    expect(useUI.getState().selection).toEqual({ kind: 'floor', id: 'g' })
  })

  it('stays where the first press put it while Tab is held', () => {
    press('Tab')
    const held = press('Tab', { repeat: true })
    expect(editing()).toBe(true)
    expect(held.preventDefault).toHaveBeenCalled()
  })

  it.each([
    ['in a text field', () => element('INPUT')],
    ['on another button of the HUD: Undo', () => element('BUTTON', { ariaLabel: 'Undo', dataset: {}, querySelector: () => null })],
    ['under another tool', () => (useUI.setState({ tool: 'wall' }), {})],
    ['while a group is being placed', () => (press('d', { ctrlKey: true }), {})],
    ['in view mode', () => (press('v'), {})],
  ])('leaves Tab to the browser %s', (_where, setUp) => {
    const event = press('Tab', setUp())
    expect(editing()).toBe(false)
    expect(event.preventDefault).not.toHaveBeenCalled()
  })

  it.each([
    ['the page, with nothing focused', () => element('BODY')],
    ['the 3D view', () => element('CANVAS')],
    ["the 3D view's wrapper", () => element('DIV', { querySelector: (selector: string) => (selector === 'canvas' ? {} : null), dataset: {} })],
    ['the Edit button, after a click on it', () => element('BUTTON', { dataset: { editModeSwitch: '' } })],
  ])('switches edit mode on and off from %s', (_where, setUp) => {
    const event = press('Tab', setUp())
    expect(editing()).toBe(true)
    expect(event.preventDefault).toHaveBeenCalled()
    press('Tab', setUp())
    expect(editing()).toBe(false)
  })

  it('is left with Escape, which the active tool hears only to give up a drag', () => {
    useUI.getState().setEditing(true)
    let dragging = true
    const handler = vi.fn(() => {
      const had = dragging
      dragging = false
      return had
    })
    unsubscribe = subscribeToolKey('Escape', handler)
    press('Escape')
    expect([editing(), handler.mock.calls.length]).toEqual([true, 1])
    press('Escape')
    expect([editing(), handler.mock.calls.length]).toEqual([false, 2])
    expect(useUI.getState().selection).toEqual({ kind: 'floor', id: 'g' })
  })

  it('is left by choosing another tool, and not taken back to it', () => {
    useUI.getState().setEditing(true)
    press('2')
    expect([useUI.getState().tool, editing()]).toEqual(['wall', false])
    press('1')
    expect([useUI.getState().tool, editing()]).toEqual(['select', false])
  })

  it('is left by view mode, and still off after it', () => {
    useUI.getState().setEditing(true)
    press('v')
    expect(editing()).toBe(false)
    press('Tab')
    expect(editing()).toBe(false)
    press('v')
    expect([useUI.getState().viewing, editing()]).toEqual([null, false])
  })
})

describe('R under the select tool', () => {
  const rectangle = (x1: number, x2: number) => [
    { x: x1, z: 0 },
    { x: x2, z: 0 },
    { x: x2, z: 1 },
    { x: x1, z: 1 },
  ]
  const turned = () => [...floors().g.nodes].sort((p, q) => p.x - q.x || p.z - q.z)
  beforeEach(() => {
    const doc = structuredClone(useHouse.getState().doc)
    doc.floors.g.nodes = rectangle(0, 2)
    useHouse.getState().load(doc)
    useUI.getState().setSelection({ kind: 'floor', id: 'g' })
  })

  it('turns the selection a quarter clockwise seen from above (+x toward +z), in one undo step', () => {
    press('r')
    // About the centre (1, 0.5): 2 m along z now, 1 m along x.
    expect(turned()).toEqual([{ x: 0.5, z: -0.5 }, { x: 0.5, z: 1.5 }, { x: 1.5, z: -0.5 }, { x: 1.5, z: 1.5 }])
    expect(useHouse.getState().past.map((e) => e.label)).toEqual(['Rotate 1 object'])
    // The corner that was at +x, -z (2, 0) has turned toward +z.
    expect(floors().g.nodes[1]).toEqual({ x: 1.5, z: 1.5 })
  })

  it('turns it the other way with Shift+R', () => {
    press('R', { shiftKey: true })
    expect(floors().g.nodes[1]).toEqual({ x: 0.5, z: -0.5 })
    press('r')
    expect(floors().g.nodes).toEqual(rectangle(0, 2))
  })

  it('leaves R to the tool with nothing selected', () => {
    useUI.getState().setSelection(null)
    const handler = vi.fn()
    unsubscribe = subscribeToolKey('R', handler)
    press('r')
    expect(handler).toHaveBeenCalledOnce()
  })

  it("shows the placing rules' toast for a turn that cannot be, and changes nothing", () => {
    const doc = structuredClone(useHouse.getState().doc)
    // 4 m along z at the lot's east edge: turned, it would reach 1.5 m past it.
    doc.floors.g.nodes = [{ x: 11, z: 0 }, { x: 12, z: 0 }, { x: 12, z: 4 }, { x: 11, z: 4 }]
    useHouse.getState().load(doc)
    useUI.getState().setSelection({ kind: 'floor', id: 'g' })
    const before = useHouse.getState().doc
    press('r')
    expect(useHouse.getState().doc).toBe(before)
    expect(useUI.getState().toasts).toHaveLength(1)
  })

  it('turns nothing for a lone room, or while a group is being placed', () => {
    useUI.getState().setSelection({ kind: 'room', id: 'x', levelId: 'ground', at: { x: 0.5, z: 0.5 } })
    press('r')
    useUI.getState().setSelection({ kind: 'floor', id: 'g' })
    press('d', { ctrlKey: true })
    press('r')
    cancelPlacing()
    expect(useHouse.getState().canUndo).toBe(false)
  })
})

describe('v14 keys', () => {
  const wall = {
    id: 'w',
    levelId: 'ground',
    a: { x: 0, z: 0 },
    b: { x: 4, z: 0 },
    bulge: 0,
    finish: { left: { kind: 'plaster', color: 'chalk' }, right: { kind: 'plaster', color: 'chalk' } },
  } as const
  beforeEach(() => {
    const doc = emptyDoc()
    doc.walls.w = structuredClone(wall)
    useHouse.getState().load(doc)
  })
  afterEach(() => leaveView())

  it('gives a typed size its keys first: a taken key switches no tool and cycles no cutaway', () => {
    const typed: string[] = []
    unsubscribe = subscribeTypedKey((char) => {
      typed.push(char)
      return true
    })
    useUI.setState({ cutaway: 'up' })
    for (const key of ['3', '.', 'x', 'c', 'm']) press(key)
    expect(typed).toEqual(['3', '.', 'x', 'c', 'm'])
    expect(useUI.getState().tool).toBe('select')
    expect(useUI.getState().cutaway).toBe('up')
  })

  it('still switches tools with a number no drawing takes', () => {
    unsubscribe = subscribeTypedKey(() => false)
    press('3')
    expect(useUI.getState().tool).toBe('room')
  })

  it('toggles Orbit and Plan with T, staying in editing', () => {
    press('t')
    expect(useUI.getState().cameraMode).toBe('plan')
    expect(useUI.getState().viewing).toBeNull()
    press('t')
    expect(useUI.getState().cameraMode).toBe('orbit')
  })

  it('hides the selected wall with H in one commit, and lets go of it', () => {
    useUI.getState().setSelection({ kind: 'wall', id: 'w' })
    press('h')
    expect(useHouse.getState().doc.walls.w.hidden).toBe(true)
    expect(useHouse.getState().past).toHaveLength(1)
    expect(useHouse.getState().past[0].label).toBe('Hide')
    expect(useUI.getState().selected).toEqual([])
  })

  it('locks the selected wall with L; nothing selected, H and L do nothing', () => {
    press('h')
    press('l')
    expect(useHouse.getState().canUndo).toBe(false)
    useUI.getState().setSelection({ kind: 'wall', id: 'w' })
    press('l')
    expect(useHouse.getState().doc.walls.w.locked).toBe(true)
    expect(useUI.getState().selection).toBeNull()
  })

  it('picks the measure tool on M, now that the measure feature is registered', () => {
    press('m')
    expect(useUI.getState().tool).toBe('measure')
  })

  it('turns the elevation with the arrows, wrapping', () => {
    chooseCameraMode('elevation')
    press('ArrowRight')
    expect(useUI.getState().elevationSide).toBe(1)
    press('ArrowLeft')
    press('ArrowLeft')
    expect(useUI.getState().elevationSide).toBe(3)
  })

  it.each(['walk', 'elevation'] as const)('goes back to orbit editing on Esc from %s', (mode) => {
    chooseCameraMode(mode)
    expect(useUI.getState().viewing).not.toBeNull()
    press('Escape')
    expect(useUI.getState().viewing).toBeNull()
    expect(useUI.getState().cameraMode).toBe('orbit')
  })
})
