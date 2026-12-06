import { OPENING_PRESETS } from './constants'
import { beforeEach, describe, expect, it } from 'vitest'
import { emptyDoc } from './doc'
import { useHouse } from './store'
import type { HouseDoc, Vec2 } from './types'
import { useUI } from './ui'

const house = () => useHouse.getState()
const wallCount = () => Object.keys(house().doc.walls).length
const square: Vec2[] = [
  { x: 0, z: 0 },
  { x: 1, z: 0 },
  { x: 1, z: 1 },
  { x: 0, z: 1 },
]
const wall = (id: string) => ({
  id,
  levelId: 'ground',
  a: { x: 0, z: 0 },
  b: { x: 4, z: 0 },
  bulge: 0,
  finish: {
    left: { kind: 'plaster', color: 'chalk' },
    right: { kind: 'plaster', color: 'chalk' },
  } as const,
})
const addWall = (id: string) => house().commit('Add wall', (draft) => void (draft.walls[id] = wall(id)))

function fixture(): HouseDoc {
  const doc = emptyDoc()
  doc.walls.w1 = wall('w1')
  doc.walls.w2 = wall('w2')
  doc.openings.o1 = {
    id: 'o1',
    wallId: 'w1',
    offset: 1,
    flip: false,
    frame: { kind: 'painted', color: '#f6f1e7' },
    leaf: { kind: 'wood', color: '#b98a5e' },
    ...structuredClone(OPENING_PRESETS.door),
  }
  doc.openings.o2 = {
    id: 'o2',
    wallId: 'w1',
    offset: 3,
    flip: false,
    frame: { kind: 'painted', color: '#f6f1e7' },
    leaf: { kind: 'wood', color: '#b98a5e' },
    ...structuredClone(OPENING_PRESETS.windowSmall),
  }
  doc.openings.o3 = {
    id: 'o3',
    wallId: 'w2',
    offset: 1,
    flip: false,
    frame: { kind: 'painted', color: '#f6f1e7' },
    leaf: { kind: 'wood', color: '#b98a5e' },
    ...structuredClone(OPENING_PRESETS.door),
  }
  doc.floors.f4 = {
    id: 'f4',
    levelId: 'ground',
    nodes: square,
    finish: { kind: 'oak', color: '#be9060' },
    height: 0,
    sideFinish: { kind: 'plaster', color: 'chalk' },
  }
  doc.floors.f3 = {
    id: 'f3',
    levelId: 'ground',
    nodes: square.slice(0, 3),
    finish: { kind: 'oak', color: '#be9060' },
    height: 0,
    sideFinish: { kind: 'plaster', color: 'chalk' },
  }
  doc.roofs.r1 = {
    id: 'r1',
    levelId: 'ground',
    nodes: square,
    bulges: [0, 0, 0, 0],
    style: 'flat',
    pitchDeg: 35,
    pitchDegB: 35,
    ridgeAlongFirstEdge: true,
    overhangs: [0.3, 0.3, 0.3, 0.3],
    baseOffset: 0,
    slabThickness: 0.2,
    slopes: { kind: 'membrane', color: '#b9ab97' },
    ends: { kind: 'plaster', color: '#a0927f' },
  }
  return doc
}

beforeEach(() => {
  house().load(emptyDoc())
  useUI.setState({
    toasts: [],
    selection: null,
    hoveredNode: null,
    tool: 'select',
  })
})

describe('history', () => {
  it('commits a change and can undo and redo it', () => {
    addWall('a')
    expect([wallCount(), house().canUndo, house().canRedo]).toEqual([1, true, false])
    house().undo()
    expect([wallCount(), house().canUndo, house().canRedo]).toEqual([0, false, true])
    house().redo()
    expect([wallCount(), house().canUndo, house().canRedo]).toEqual([1, true, false])
  })

  it('never mutates a document that was already published', () => {
    addWall('a')
    const before = house().doc
    house().commit('Move wall', (draft) => void (draft.walls.a.a.x = 9))
    expect(before.walls.a.a.x).toBe(0)
    house().undo()
    expect(house().doc.walls.a.a.x).toBe(0)
  })

  it('ignores undo and redo with empty stacks', () => {
    const before = house().doc
    house().undo()
    house().redo()
    expect(house().doc).toBe(before)
  })

  it('clears the redo stack on a new commit', () => {
    addWall('a')
    house().undo()
    addWall('b')
    expect(house().canRedo).toBe(false)
    house().redo()
    expect(Object.keys(house().doc.walls)).toEqual(['b'])
  })

  it('keeps 200 steps, dropping the oldest', () => {
    for (let i = 0; i < 205; i++) addWall(`w${i}`)
    let steps = 0
    while (house().canUndo) {
      house().undo()
      steps++
    }
    expect(steps).toBe(200)
    expect(wallCount()).toBe(5)
  })

  it('clears both stacks on load', () => {
    addWall('a')
    addWall('b')
    house().undo()
    house().load(fixture())
    expect([house().canUndo, house().canRedo]).toEqual([false, false])
    house().undo()
    expect(house().doc).toEqual(fixture())
  })
})

describe('deleteWall', () => {
  beforeEach(() => house().load(fixture()))

  it('removes the wall and its openings in one commit', () => {
    house().deleteWall('w1')
    expect(Object.keys(house().doc.walls)).toEqual(['w2'])
    expect(Object.keys(house().doc.openings)).toEqual(['o3'])
    house().undo()
    expect(house().doc).toEqual(fixture())
    expect(house().canUndo).toBe(false)
  })

  it('does nothing for an unknown id', () => {
    house().deleteWall('nope')
    expect(house().canUndo).toBe(false)
  })
})

describe('deleteShapeNode', () => {
  beforeEach(() => house().load(fixture()))

  it('refuses on a 3-node shape and says why', () => {
    expect(house().deleteShapeNode('floor', 'f3', 0)).toBe(false)
    expect(house().doc.floors.f3.nodes).toHaveLength(3)
    expect(house().canUndo).toBe(false)
    expect(useUI.getState().toasts.map((t) => t.message)).toEqual(['A shape needs at least 3 points'])
  })

  it.each([
    [1, [0, 0.3, 0.4]],
    [0, [0.2, 0.3, 0]],
    [3, [0.1, 0.2, 0]],
  ])('joins the two roof edges at removed node %i into one straight edge', (index, bulges) => {
    house().commit('Bend', (draft) => void (draft.roofs.r1.bulges = [0.1, 0.2, 0.3, 0.4]))
    house().deleteShapeNode('roof', 'r1', index)
    expect(house().doc.roofs.r1.bulges).toEqual(bulges)
  })

  it('removes one node of a 4-node shape in one commit', () => {
    useUI.setState({ hoveredNode: { kind: 'roof', id: 'r1', index: 1 } })
    expect(house().deleteShapeNode('roof', 'r1', 1)).toBe(true)
    expect(house().doc.roofs.r1.nodes).toEqual([square[0], square[2], square[3]])
    expect(useUI.getState().hoveredNode).toBeNull()
    house().undo()
    expect(house().doc.roofs.r1.nodes).toEqual(square)
  })

  it('ignores an unknown shape or an index out of range', () => {
    expect(house().deleteShapeNode('floor', 'nope', 0)).toBe(false)
    expect(house().deleteShapeNode('floor', 'f4', 4)).toBe(false)
  })

  it('refuses any point of a gable roof, which only exists as a rectangle', () => {
    house().commit('Make gable', (draft) => void (draft.roofs.r1.style = 'gable'))
    expect(house().deleteShapeNode('roof', 'r1', 0)).toBe(false)
    expect(house().doc.roofs.r1.nodes).toHaveLength(4)
    expect(useUI.getState().toasts.map((t) => t.message)).toContain('Gable roofs need exactly 4 points')
  })

  it('refuses a deletion that would leave a flat (zero-area) outline', () => {
    house().commit('Add line-ish floor', (draft) => {
      draft.floors.fl = {
        id: 'fl',
        levelId: 'ground',
        finish: { kind: 'oak', color: '#be9060' },
        height: 0,
        sideFinish: { kind: 'plaster', color: 'chalk' },
        nodes: [
          { x: 0, z: 0 },
          { x: 2, z: 0 },
          { x: 4, z: 0 },
          { x: 4, z: 4 },
        ],
      }
    })
    const before = house().past.length
    expect(house().deleteShapeNode('floor', 'fl', 3)).toBe(false)
    expect(house().doc.floors.fl.nodes).toHaveLength(4)
    expect(house().past.length).toBe(before)
  })

  it('still rejects unknown shapes and bad indices', () => {
    expect(house().deleteShapeNode('floor', 'nope', 0)).toBe(false)
    expect(house().deleteShapeNode('floor', 'f4', 4)).toBe(false)
    expect(house().deleteShapeNode('floor', 'f4', -1)).toBe(false)
    expect(house().canUndo).toBe(false)
  })
})

describe('deleteSelection', () => {
  beforeEach(() => house().load(fixture()))

  it('does nothing without a selection', () => {
    house().deleteSelection()
    expect(house().canUndo).toBe(false)
  })

  it.each([
    ['wall', 'w1', 'walls'],
    ['opening', 'o1', 'openings'],
    ['floor', 'f4', 'floors'],
    ['roof', 'r1', 'roofs'],
  ] as const)('deletes the selected %s and clears the selection', (kind, id, collection) => {
    useUI.getState().setSelection({ kind, id })
    house().deleteSelection()
    expect(house().doc[collection][id]).toBeUndefined()
    expect(useUI.getState().selection).toBeNull()
    expect(house().canUndo).toBe(true)
  })

  it('does not commit for a selection that no longer exists', () => {
    useUI.getState().setSelection({ kind: 'floor', id: 'gone' })
    house().deleteSelection()
    expect(house().canUndo).toBe(false)
    expect(useUI.getState().selection).toBeNull()
  })

  it('drops a selection that undo removed', () => {
    addWall('new')
    useUI.getState().setSelection({ kind: 'wall', id: 'new' })
    house().undo()
    expect(useUI.getState().selection).toBeNull()
  })
})
