import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { useHouse } from '../../core/store'
import { emptyDoc } from '../../core/doc'
import type { Column } from '../../core/types'
import { beginColumnDrag, endColumnDrag, updateColumnDrag, useColumnDrag } from './columnDrag'

// The tests run in node: the drag listens on the window and captures the pointer on its element, so both are stubbed.
const element = { setPointerCapture: () => {}, releasePointerCapture: () => {} } as unknown as Element

const column: Column = { id: 'c1', at: { x: 1, z: 1 }, section: 'square', width: 0.2, height: 3 }

beforeAll(() => {
  Object.assign(globalThis, { window: { addEventListener: () => {}, removeEventListener: () => {} } })
})

beforeEach(() => {
  const doc = emptyDoc()
  doc.columns.c1 = { ...column }
  useHouse.getState().load(doc)
  endColumnDrag(false)
})

const columnNow = () => useHouse.getState().doc.columns.c1

describe('a column drag', () => {
  it('commits a moved column as one undo step, under its label', () => {
    beginColumnDrag(column, 'Move column', element, 1)
    updateColumnDrag({ ...column, at: { x: 2, z: 2 } })
    updateColumnDrag({ ...column, at: { x: 3, z: 3 } })
    endColumnDrag(true)

    expect(useHouse.getState().past).toHaveLength(1)
    expect(useHouse.getState().past[0].label).toBe('Move column')
    expect(columnNow().at).toEqual({ x: 3, z: 3 })
    expect(useColumnDrag.getState().drag).toBeNull()
  })

  it('reverts when abandoned, so nothing is committed', () => {
    beginColumnDrag(column, 'Resize column', element, 1)
    updateColumnDrag({ ...column, height: 5 })
    endColumnDrag(false)

    expect(useHouse.getState().past).toHaveLength(0)
    expect(columnNow().height).toBe(3)
    expect(useColumnDrag.getState().drag).toBeNull()
  })

  it('commits nothing when the column ends where it started (a click)', () => {
    beginColumnDrag(column, 'Move column', element, 1)
    endColumnDrag(true)

    expect(useHouse.getState().past).toHaveLength(0)
  })

  it('commits a resize with its new width and height', () => {
    beginColumnDrag(column, 'Resize column', element, 1)
    updateColumnDrag({ ...column, width: 0.4, height: 2.5 })
    endColumnDrag(true)

    expect(useHouse.getState().past.map((entry) => entry.label)).toEqual(['Resize column'])
    expect(columnNow()).toMatchObject({ width: 0.4, height: 2.5 })
  })
})
