import type { ThreeEvent } from '@react-three/fiber'
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { useHouse } from '../../core/store'
import type { Column } from '../../core/types'
import { beginColumnDrag, endColumnDrag, pastClickSlop, updateColumnDrag, useColumnDrag, type ColumnDragKind } from './columnDrag'

// The tests run in node: the drag listens on the window and captures the pointer on its element, so both are stubbed.
const element = {
  setPointerCapture: () => {},
  releasePointerCapture: () => {},
}

/** The parts of a press the drag reads: where it landed, and which element took it. */
function press(clientX = 0, clientY = 0, point = { x: 1, y: 0, z: 1 }) {
  return {
    target: element,
    pointerId: 1,
    clientX,
    clientY,
    point,
  } as unknown as ThreeEvent<PointerEvent>
}

const column: Column = {
  id: 'c1',
  levelId: 'ground',
  at: { x: 1, z: 1 },
  section: 'square',
  width: 0.2,
  height: 3,
  finish: { kind: 'metal', color: '#6e757d' },
}

beforeAll(() => {
  Object.assign(globalThis, {
    window: { addEventListener: () => {}, removeEventListener: () => {} },
  })
})

beforeEach(() => {
  const doc = emptyDoc()
  doc.columns.c1 = { ...column }
  useHouse.getState().load(doc)
  endColumnDrag(false)
})

const columnNow = () => useHouse.getState().doc.columns.c1

function begin(kind: ColumnDragKind) {
  beginColumnDrag(column, kind, press())
}

describe('a column drag', () => {
  it('commits a moved column as one undo step, under its label', () => {
    begin('move')
    updateColumnDrag({ ...column, at: { x: 2, z: 2 } })
    updateColumnDrag({ ...column, at: { x: 3, z: 3 } })
    endColumnDrag(true)

    expect(useHouse.getState().past).toHaveLength(1)
    expect(useHouse.getState().past[0].label).toBe('Move column')
    expect(columnNow().at).toEqual({ x: 3, z: 3 })
    expect(useColumnDrag.getState().drag).toBeNull()
  })

  it('reverts when abandoned, so nothing is committed', () => {
    begin('height')
    updateColumnDrag({ ...column, height: 5 })
    endColumnDrag(false)

    expect(useHouse.getState().past).toHaveLength(0)
    expect(columnNow().height).toBe(3)
    expect(useColumnDrag.getState().drag).toBeNull()
  })

  it('commits nothing when the column ends where it started (a click)', () => {
    begin('move')
    endColumnDrag(true)

    expect(useHouse.getState().past).toHaveLength(0)
  })

  it('commits a width resize under the resize label', () => {
    begin('width')
    updateColumnDrag({ ...column, width: 0.4, height: 3 })
    endColumnDrag(true)

    expect(useHouse.getState().past.map((entry) => entry.label)).toEqual(['Resize column'])
    expect(columnNow()).toMatchObject({ width: 0.4, height: 3 })
  })

  it('commits a height resize with its new height', () => {
    begin('height')
    updateColumnDrag({ ...column, height: 2.5 })
    endColumnDrag(true)

    expect(useHouse.getState().past.map((entry) => entry.label)).toEqual(['Resize column'])
    expect(columnNow().height).toBe(2.5)
  })

  it('commits nothing, and keeps the redo, when an undo lands while it is held', () => {
    useHouse.getState().commit('Edit column', (draft) => void (draft.columns.c1.width = 0.3))
    begin('move')
    updateColumnDrag({ ...column, at: { x: 3, z: 3 } })
    useHouse.getState().undo()
    endColumnDrag(true)

    expect(columnNow()).toMatchObject({ at: { x: 1, z: 1 }, width: 0.2 })
    expect(useHouse.getState().future.map((entry) => entry.label)).toEqual(['Edit column'])
    expect(useColumnDrag.getState().drag).toBeNull()
  })
})

describe('a move grip', () => {
  it('remembers the press height and the column centre relative to the press', () => {
    // Pressed 2 m up the column, where the ground point under the ray is (0, 0), so the centre sits at (1, 1) from it.
    beginColumnDrag(column, 'move', press(0, 0, { x: 0, y: 2, z: 0 }))
    expect(useColumnDrag.getState().drag?.grip).toEqual({
      y: 2,
      offset: { x: 1, z: 1 },
    })
    endColumnDrag(false)
  })

  it('has no grip for a resize', () => {
    begin('width')
    expect(useColumnDrag.getState().drag?.grip).toBeNull()
    endColumnDrag(false)
  })
})

describe('pastClickSlop', () => {
  it('is false until the pointer has travelled more than 4 px from the press', () => {
    beginColumnDrag(column, 'height', press(100, 100))
    const drag = useColumnDrag.getState().drag!
    expect(pastClickSlop(drag, { clientX: 103, clientY: 102 })).toBe(false)
    expect(pastClickSlop(drag, { clientX: 104, clientY: 104 })).toBe(true)
    endColumnDrag(false)
  })
})
