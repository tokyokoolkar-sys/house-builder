import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { emptyDoc } from './doc'
import { handleClipboard, handleKeyDown, handleRightClick } from './keyboard'
import { cancelPlacing, usePlacing } from './groupActions'
import { useHouse } from './store'
import { subscribeToolKey } from './toolKeys'
import { useUI } from './ui'
import { leaveView } from '../features/view/view'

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
    selection: { kind: 'floor', id: 'g' },
    hoveredNode: null,
    toasts: [],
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
  it('switches tools with 1 to 9', () => {
    press('7')
    expect(useUI.getState().tool).toBe('paint')
    press('8')
    expect(useUI.getState().tool).toBe('column')
    press('2')
    expect(useUI.getState().tool).toBe('wall')
    press('9')
    expect(useUI.getState().tool).toBe('stair')
    press('0')
    expect(useUI.getState().tool).toBe('stair')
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

  it('toggles top-down with T, cycles cutaway with C and toggles blur with B', () => {
    useUI.setState({ topDown: false, cutaway: 'up', focusBlur: true })
    press('t')
    press('c')
    press('b')
    const { topDown, cutaway, focusBlur } = useUI.getState()
    expect([topDown, cutaway, focusBlur]).toEqual([true, 'roofOff', false])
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
    const seen: string[] = []
    const offs = (['Escape', 'Enter', 'R'] as const).map((k) => subscribeToolKey(k, () => void seen.push(k)))
    unsubscribe = () => offs.forEach((off) => off())
    press('Escape')
    press('Enter')
    press('r')
    expect(seen).toEqual(['Escape', 'Enter', 'R'])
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

  it('removes the hovered point when no tool takes it', () => {
    useUI.setState({ hoveredNode: { kind: 'floor', id: 'f', index: 0 } })
    handleRightClick()
    expect(floors().f.nodes).toHaveLength(3)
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

  it('still looks around with T and B; G does nothing, as view mode shows no grid', () => {
    useUI.setState({ topDown: false, focusBlur: false, gridShown: true })
    press('v')
    for (const key of ['t', 'b', 'g']) press(key)
    const { topDown, focusBlur, gridShown } = useUI.getState()
    expect([topDown, focusBlur, gridShown]).toEqual([true, true, true])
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
