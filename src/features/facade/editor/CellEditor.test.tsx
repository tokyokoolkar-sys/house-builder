// v36 (SPEC v36 rule 13): the cell editor as a whole: when it shows and closes, Esc's order, its keys against the
// house's, undo inside it, and a typed number settling. (No DOM here: markup is read from a server render, keys and
// fields through their handlers.)
import type { ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useHouse } from '../../../core/store'
import { useUI, type Viewing } from '../../../core/ui'
import { useCellEditor } from '../editorStore'
import { editCell, patternAt, setPart } from './cellEdit'
import { CellEditor, CellEditorOverlay } from './CellEditor'
import { addKind, CROSSING, editorClipboard, editorKeyDown, followPart, outlineClick, removePart, select, useEditorView, type EditorKey } from './editorView'
import { numberHandlers } from './typedNumber'
import { patternDoc, WALL } from './testCells'

function html(element: ReactElement): string {
  const stores = [useUI, useHouse, useCellEditor, useEditorView] as const
  const restore = stores.map((store) => {
    const first = store.getInitialState() as object
    const saved = { ...first }
    Object.assign(first, store.getState())
    return () => Object.assign(first, saved)
  })
  const markup = renderToStaticMarkup(element)
  restore.forEach((undo) => undo())
  return markup
}

/** A key press as the window hears it; `stopped` and `prevented` count what the handler did. */
function press(key: string, more: Partial<EditorKey> = {}) {
  const seen = { stopped: 0, prevented: 0 }
  const event: EditorKey = {
    key,
    ctrlKey: false,
    metaKey: false,
    shiftKey: false,
    altKey: false,
    repeat: false,
    target: null,
    preventDefault: () => void seen.prevented++,
    stopPropagation: () => void seen.stopped++,
    ...more,
  }
  editorKeyDown(event)
  return seen
}

const parts = () => patternAt(useHouse.getState().doc, WALL)?.cell.parts ?? []

beforeEach(() => {
  useCellEditor.getState().close()
  useHouse.getState().load(patternDoc())
  useUI.setState({ toasts: [], selection: null, selected: [] })
})

describe('opening and closing', () => {
  it('opens on a pattern and shows the bar, the card and the parts', () => {
    useCellEditor.getState().open(WALL)
    expect(useCellEditor.getState().target).toEqual(WALL)
    const markup = html(<CellEditorOverlay target={WALL} />)
    expect(markup).toContain('Editing cell')
    expect(markup).toContain('Custom pattern')
    expect(markup).toContain('>Done<')
    expect(markup).toContain('>Box 1<')
    for (const kind of ['Box', 'Wedge', 'Cylinder', 'Prism', 'Panel', 'Mesh']) expect(markup).toContain(`>${kind}</button>`)
    expect(markup).toContain('aria-label="Cell width"')
  })

  it('names the preset in the bar', () => {
    useHouse.getState().commit('Facade: Sawtooth', (draft) => {
      draft.walls.a.facade!.left!.pattern!.preset = 'hitAndMiss'
    })
    expect(html(<CellEditorOverlay target={WALL} />)).toContain('Hit and miss')
  })

  it('closes at once on a target that is no pattern', () => {
    useCellEditor.getState().open({ kind: 'wall', wallId: 'a', side: 'right' })
    expect(useCellEditor.getState().target).toBeNull()
    useHouse.getState().commit('Facade: Louvres', (draft) => {
      draft.walls.a.facade!.left!.kind = 'louvreV'
    })
    useCellEditor.getState().open(WALL)
    expect(useCellEditor.getState().target).toBeNull()
    expect(html(<CellEditor />)).toBe('')
  })

  it('closes when an undo takes its pattern away', () => {
    useHouse.getState().load(patternDoc())
    const doc = structuredClone(useHouse.getState().doc)
    delete doc.walls.a.facade
    useHouse.getState().load(doc)
    useHouse.getState().commit('Facade: Sawtooth', (draft) => {
      draft.walls.a.facade = patternDoc().walls.a.facade
    })
    useCellEditor.getState().open(WALL)
    // Not the editor's Ctrl+Z (it stops at the opening): the house's history moved under it.
    useHouse.getState().undo()
    expect(useCellEditor.getState().target).toBeNull()
  })
})

describe('keys', () => {
  beforeEach(() => useCellEditor.getState().open(WALL))

  it('Esc closes an open popover first, then a drawing, then the editor', () => {
    useEditorView.setState({ popover: 'place', selected: 0, drawing: [] })
    press('Escape')
    expect(useEditorView.getState().popover).toBeNull()
    expect(useEditorView.getState().drawing).toEqual([])
    expect(useCellEditor.getState().target).toEqual(WALL)
    press('Escape')
    expect(useEditorView.getState().drawing).toBeNull()
    expect(useCellEditor.getState().target).toEqual(WALL)
    press('Escape')
    expect(useCellEditor.getState().target).toBeNull()
  })

  it('stops every key outside a field so the house hears none, and leaves a field\'s keys to it', () => {
    useEditorView.setState({ selected: 0 })
    const typed = press('Delete', { target: { tagName: 'INPUT' } as unknown as EventTarget })
    expect(typed.stopped).toBe(0)
    expect(parts()).toHaveLength(1)
    for (const key of ['1', 'v', 'Tab', 'c', 'h', 'PageUp']) expect(press(key).stopped).toBe(1)
    expect(useUI.getState().tool).toBe('select')
    expect(useUI.getState().viewing).toBeNull()
    const delKey = press('Delete')
    expect(delKey.stopped).toBe(1)
    expect(parts()).toHaveLength(0)
    expect(useHouse.getState().doc.walls.a).toBeDefined()
  })

  it('switches the gizmo with W, E and R, and duplicates with Ctrl+D', () => {
    press('e')
    expect(useEditorView.getState().gizmo).toBe('rotate')
    press('r')
    expect(useEditorView.getState().gizmo).toBe('scale')
    press('w')
    expect(useEditorView.getState().gizmo).toBe('translate')
    useEditorView.setState({ selected: 0 })
    expect(press('d', { ctrlKey: true }).prevented).toBe(1)
    expect(parts()).toHaveLength(2)
    expect(useEditorView.getState().selected).toBe(1)
  })

  it('undoes and redoes the house history with Ctrl+Z and Ctrl+Shift+Z', () => {
    editCell(WALL, 'Cell: move part', (cell) => setPart(cell, 0, { x: 0.1 }))
    expect(parts()[0].x).toBe(0.1)
    press('z', { ctrlKey: true })
    expect(parts()[0].x).toBe(0)
    press('z', { ctrlKey: true, shiftKey: true })
    expect(parts()[0].x).toBe(0.1)
    expect(useCellEditor.getState().target).toEqual(WALL)
  })

  it('undoes and redoes only the steps made since the editor opened', () => {
    useCellEditor.getState().close()
    const moveWall = (x: number) =>
      useHouse.getState().commit('Move wall', (draft) => {
        draft.walls.a.b = { x, z: 0 }
      })
    moveWall(5)
    moveWall(6)
    useHouse.getState().undo()
    useCellEditor.getState().open(WALL)
    // The wall move undone before the opening is not the editor's to redo.
    press('z', { ctrlKey: true, shiftKey: true })
    expect(useHouse.getState().doc.walls.a.b.x).toBe(5)
    addKind('box')
    press('z', { ctrlKey: true })
    press('z', { ctrlKey: true })
    expect(parts()).toHaveLength(1)
    expect(useHouse.getState().doc.walls.a.b.x).toBe(5)
    expect(useCellEditor.getState().target).toEqual(WALL)
    press('y', { ctrlKey: true })
    press('y', { ctrlKey: true })
    expect(parts()).toHaveLength(2)
    expect(useHouse.getState().past.map((e) => e.label)).toEqual(['Move wall', 'Cell: add box'])
  })

  it('keeps the selected part selected when an undo brings back a part before it', () => {
    addKind('wedge')
    addKind('cylinder')
    select(2)
    removePart(0)
    expect(parts()[useEditorView.getState().selected!].kind).toBe('cylinder')
    press('z', { ctrlKey: true })
    expect(parts().map((p) => p.kind)).toEqual(['box', 'wedge', 'cylinder'])
    expect(useEditorView.getState().selected).toBe(2)
    // Its own edits keep it too.
    editCell(WALL, 'Cell: move part', (cell) => setPart(cell, 2, { x: 0.03 }))
    press('z', { ctrlKey: true })
    expect(useEditorView.getState().selected).toBe(2)
  })

  it('keeps the selected last part when a part before it is deleted, and lets go of a deleted one', () => {
    addKind('wedge')
    addKind('cylinder')
    select(2)
    removePart(0)
    expect(useEditorView.getState().selected).toBe(1)
    expect(parts()[1].kind).toBe('cylinder')
    removePart(1)
    expect(useEditorView.getState().selected).toBeNull()
  })

  it('follows a part by what it is, and among identical twins by its place among them', () => {
    const [box, wedge] = [parts()[0], { ...parts()[0], kind: 'wedge' as const }]
    const moved = { ...box, x: 0.04 }
    expect(followPart([wedge, box, box], [box, box], 2)).toBe(1)
    expect(followPart([box, box], [box], 1)).toBeNull()
    expect(followPart([wedge, box], [wedge, moved], 1)).toBe(1)
    expect(followPart([wedge, box], [moved, wedge, box], 0)).toBe(1)
    expect(followPart([wedge, box], [box], 0)).toBeNull()
  })

  it('adds nothing, selects nothing and draws nothing while the house is only viewed', () => {
    useUI.setState({ viewing: { slice: 'g', roofs: true } as unknown as Viewing })
    try {
      expect(addKind('prism')).toBe(false)
    } finally {
      useUI.setState({ viewing: null })
    }
    expect(parts()).toHaveLength(1)
    expect(useEditorView.getState()).toMatchObject({ selected: null, drawing: null })
  })

  it('lets go of a selection an undo took away', () => {
    editCell(WALL, 'Cell: add box', (cell) => ({ ...cell, parts: [...cell.parts, { ...cell.parts[0] }] }))
    useEditorView.setState({ selected: 1 })
    press('z', { ctrlKey: true })
    expect(useEditorView.getState().selected).toBeNull()
  })

  it('keeps copy and paste outside a field from the house', () => {
    const stop = vi.fn()
    editorClipboard({ target: null, stopPropagation: stop })
    editorClipboard({ target: { tagName: 'TEXTAREA' } as unknown as EventTarget, stopPropagation: stop })
    expect(stop).toHaveBeenCalledTimes(1)
  })

  it('adds a prism and draws it: a crossing click refused, Enter closes, one undo step for each', () => {
    // The add is the card's; a click on the grid is OutlineDraw's (outlineClick).
    addKind('prism')
    expect(useEditorView.getState()).toMatchObject({ selected: 1, drawing: [] })
    outlineClick({ x: 0, z: 0 }, 0.01)
    outlineClick({ x: 0.1, z: 0 }, 0.01)
    outlineClick({ x: 0, z: 0.1 }, 0.01)
    // Back down through the first edge.
    outlineClick({ x: 0.05, z: -0.05 }, 0.01)
    expect(useUI.getState().toasts.map((t) => t.message)).toEqual([CROSSING])
    expect(useEditorView.getState().drawing).toHaveLength(3)
    press('Enter')
    expect(useEditorView.getState().drawing).toBeNull()
    expect(useHouse.getState().past.map((e) => e.label)).toEqual(['Cell: add prism', 'Cell: outline'])
    expect(parts()[1]).toMatchObject({ kind: 'prism', x: 0.05, y: 0.05, sx: 0.1, sy: 0.1 })
  })

  it('closes a drawing on a click at its first point, and Esc leaves the prism as it was', () => {
    addKind('prism')
    for (const p of [{ x: 0, z: 0 }, { x: 0.2, z: 0 }, { x: 0.2, z: 0.2 }, { x: 0.004, z: 0.003 }]) outlineClick(p, 0.01)
    expect(useEditorView.getState().drawing).toBeNull()
    expect(parts()[1].outline).toHaveLength(3)
    const before = structuredClone(parts()[1])
    useEditorView.setState({ drawing: [{ x: 0, z: 0 }] })
    press('Escape')
    expect(parts()[1]).toEqual(before)
    expect(useCellEditor.getState().target).toEqual(WALL)
  })
})

describe('a typed number', () => {
  it('settles "0.2" typed into a size field as 0.2, on Enter, never per keystroke', () => {
    const commits: number[] = []
    let draft: string | null = null
    const field = () =>
      numberHandlers({ value: 0.065, rule: { min: 0.005, max: 3, step: 0.001 }, onCommit: (v) => commits.push(v), draft, setDraft: (d) => (draft = d) })
    const box = { dataset: {} as DOMStringMap, blur: () => field().onBlur({ currentTarget: box }) }
    const key = (name: string) => ({ key: name, preventDefault() {}, stopPropagation() {}, currentTarget: box })
    field().onFocus()
    expect(draft).toBe('0.065')
    for (const text of ['', '0', '0.', '0.2']) field().onChange(text)
    expect(commits).toEqual([])
    field().onKeyDown(key('Enter'))
    expect(commits).toEqual([0.2])
    expect(draft).toBeNull()
  })

  it('puts the value back on Escape, and steps with the arrows', () => {
    const commits: number[] = []
    let draft: string | null = null
    const field = () => numberHandlers({ value: 45, rule: { min: -180, max: 180, step: 1 }, onCommit: (v) => commits.push(v), draft, setDraft: (d) => (draft = d) })
    const box = { dataset: {} as DOMStringMap, blur: () => field().onBlur({ currentTarget: box }) }
    const key = (name: string) => ({ key: name, preventDefault() {}, stopPropagation() {}, currentTarget: box })
    field().onFocus()
    field().onChange('90')
    field().onKeyDown(key('Escape'))
    expect(commits).toEqual([])
    field().onFocus()
    field().onKeyDown(key('ArrowUp'))
    expect(commits).toEqual([46])
  })

  it('settles typed text on leaving the field too, pulled into range', () => {
    const commits: number[] = []
    let draft: string | null = null
    const field = () => numberHandlers({ value: 0.1, rule: { min: 0.005, max: 3, step: 0.001 }, onCommit: (v) => commits.push(v), draft, setDraft: (d) => (draft = d) })
    field().onFocus()
    field().onChange('0,0001')
    field().onBlur({ currentTarget: { dataset: {} } })
    expect(commits).toEqual([0.005])
  })
})
