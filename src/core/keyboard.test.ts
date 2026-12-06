import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { emptyDoc } from './doc'
import { handleKeyDown, handleRightClick } from './keyboard'
import { useHouse } from './store'
import { subscribeToolKey } from './toolKeys'
import { useUI } from './ui'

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
