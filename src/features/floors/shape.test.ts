import { afterEach, describe, expect, it } from 'vitest'
import { FLOOR_Y, SHAPE_GRID_STEP, SNAP_RADIUS } from '../../core/constants'
import { DEFAULT_FINISH } from '../../core/finishes'
import { snapToGrid, shapeStep } from '../../core/snap'
import { useHouse } from '../../core/store'
import { useUI } from '../../core/ui'
import type { Vec2 } from '../../core/types'
import type { Wall } from '../../core/types'
import { docWith } from '../walls/testDocs'
import { addNode, canClose, closesShape, landNode, refusal, snapFloorPoint, wallSnapPoints } from './shape'
import { LOT_DEFAULT } from '../../core/constants'

const LOT24 = { lot: { w: LOT_DEFAULT, d: LOT_DEFAULT } }

const at = (x: number, z: number): Vec2 => ({ x, z })

const square = [at(0, 0), at(2, 0), at(2, 2), at(0, 2)]

describe('snapFloorPoint', () => {
  it('prefers a wall endpoint within the radius over the grid', () => {
    // The grid would give (1, 0); the wall end is 0.28 m away, inside the 0.3 m radius.
    const endpoint = at(1.4, 0.4)
    expect(snapFloorPoint(LOT24, at(1.2, 0.2), [endpoint])).toEqual(endpoint)
  })

  it('falls back to the grid when the nearest wall end is outside the radius', () => {
    const farEnd = at(1.4, 0.4 + SNAP_RADIUS + 0.05)
    expect(snapFloorPoint(LOT24, at(1.2, 0.2), [farEnd])).toEqual(at(1, 0))
  })

  it('rounds to the shape grid', () => {
    expect(SHAPE_GRID_STEP).toBe(0.5)
    expect(snapFloorPoint(LOT24, at(0.74, -0.26), [])).toEqual(at(0.5, -0.5))
    expect(snapFloorPoint(LOT24, at(0.76, 1.24), [])).toEqual(at(1, 1.0))
  })

  it('clamps to the lot', () => {
    expect(snapFloorPoint(LOT24, at(15, -20), [])).toEqual(at(12, -12))
  })

  describe('with another points size (SPEC v9 Q15)', () => {
    afterEach(() => useUI.getState().setGridSizes({ shape: SHAPE_GRID_STEP }))

    it('rounds to tenths, cleanly, and to quarters', () => {
      useUI.getState().setGridSizes({ shape: 0.1 })
      expect(snapFloorPoint(LOT24, at(0.31, -0.68), [])).toEqual(at(0.3, -0.7))
      useUI.getState().setGridSizes({ shape: 0.25 })
      expect(snapFloorPoint(LOT24, at(0.31, -0.68), [])).toEqual(at(0.25, -0.75))
    })

    it('still prefers a wall end within the radius', () => {
      useUI.getState().setGridSizes({ shape: 0.1 })
      expect(snapFloorPoint(LOT24, at(1.2, 0.2), [at(1.4, 0.4)])).toEqual(at(1.4, 0.4))
    })
  })
})

describe('closesShape', () => {
  it('closes when the point is within the radius of the first node and there are three or more nodes', () => {
    expect(closesShape(square.slice(0, 3), at(0.2, 0.1))).toBe(true)
  })

  it('does not close with fewer than three nodes', () => {
    expect(closesShape(square.slice(0, 2), at(0, 0))).toBe(false)
  })

  it('does not close when the point is away from the first node', () => {
    expect(closesShape(square, at(0.5, 0.5))).toBe(false)
  })
})

describe('canClose', () => {
  it('accepts a simple polygon', () => {
    expect(canClose(square)).toBe(true)
  })

  it('refuses a bow-tie that crosses itself', () => {
    // The first and third edges cross at (4/3, 4/3).
    expect(canClose([at(0, 0), at(4, 4), at(4, 0), at(0, 2)])).toBe(false)
  })

  it('refuses a shape with no area', () => {
    expect(canClose([at(0, 0), at(1, 1), at(2, 2)])).toBe(false)
  })
})

describe('refusal', () => {
  it('says why a bow-tie is refused', () => {
    expect(refusal([at(0, 0), at(4, 4), at(4, 0), at(0, 2)])).toBe("A floor can't cross itself")
  })

  it('says a shape with no area is refused for that reason', () => {
    expect(refusal([at(0, 0), at(1, 1), at(2, 2)])).toBe('A floor needs some area')
  })
})

describe('addNode', () => {
  it('appends a point', () => {
    expect(addNode([at(0, 0)], at(1, 0))).toEqual([at(0, 0), at(1, 0)])
  })

  it('ignores a click on the same spot as the last node', () => {
    const nodes = [at(0, 0), at(1, 0)]
    expect(addNode(nodes, at(1, 0))).toBe(nodes)
  })

  it('ignores a click on the first node while there are fewer than three nodes', () => {
    const nodes = [at(0, 0), at(2, 0)]
    expect(addNode(nodes, at(0, 0))).toBe(nodes)
  })

  it('still adds a point equal to the first node once there are three nodes', () => {
    // With three nodes that click closes the shape in the tool; addNode itself is not the closer.
    const nodes = [at(0, 0), at(2, 0), at(2, 2)]
    expect(addNode(nodes, at(0, 0))).toEqual([...nodes, at(0, 0)])
  })

  it('does not mutate its input', () => {
    const nodes = [at(0, 0)]
    addNode(nodes, at(1, 0))
    expect(nodes).toEqual([at(0, 0)])
  })
})

describe('wallSnapPoints', () => {
  const wall = (bulge: number): Wall => ({
    id: 'w', levelId: 'ground',
    a: at(0, 0),
    b: at(4, 0),
    bulge,
    finish: {
      left: { kind: 'plaster', color: 'chalk' },
      right: { kind: 'plaster', color: 'chalk' },
    },
  })

  it('adds only the ends of a straight wall', () => {
    expect(wallSnapPoints(wall(0))).toEqual([at(0, 0), at(4, 0)])
  })

  it('adds the ends and the arc midpoint of a curved wall', () => {
    const points = wallSnapPoints(wall(1))
    expect(points).toHaveLength(3)
    expect(points.slice(0, 2)).toEqual([at(0, 0), at(4, 0)])
    // A sagitta of 1 m on a 4 m chord: the arc's midpoint sits 1 m off the chord, at x = 2.
    const [, , mid] = points
    expect(mid.x).toBeCloseTo(2)
    expect(Math.abs(mid.z)).toBeCloseTo(1)
  })
})

describe('landNode (SPEC v11 rule 1)', () => {
  const wallDoc = () => docWith({ n: [0, 0, 4, 0] })
  const floorDoc = () => {
    const doc = docWith({})
    doc.floors.f = {
      id: 'f',
      levelId: 'ground',
      nodes: [at(5, 5), at(6, 5), at(6, 6)],
      finish: DEFAULT_FINISH.floor('oak'),
      height: 0,
      sideFinish: { kind: 'plaster', color: 'chalk' },
    }
    return doc
  }
  const land = (point: Vec2, extra: Partial<Parameters<typeof landNode>[0]> = {}) =>
    landNode({ point, y: FLOOR_Y, levelId: 'ground', radius: 0.3, ...extra })

  afterEach(() => useUI.setState({ objectSnap: true }))

  it('lands a point near a wall on its line (v42 S2), and on the face only zoomed in, with the line out of reach', () => {
    useHouse.getState().load(wallDoc())
    expect(land(at(1, 0.08))).toEqual(at(1, 0))
    expect(land(at(1, 0.08), { radius: 0.05 })).toEqual(at(1, 0.075))
  })

  it('takes the grid with Ctrl held, with the switch off, or with nothing in reach', () => {
    useHouse.getState().load(wallDoc())
    const grid = snapToGrid(at(1, 0.08), shapeStep())
    expect(land(at(1, 0.08), { ctrlKey: true })).toEqual(grid)
    useUI.setState({ objectSnap: false })
    expect(land(at(1, 0.08))).toEqual(grid)
    useUI.setState({ objectSnap: true })
    expect(land(at(1, 2.2))).toEqual(snapToGrid(at(1, 2.2), shapeStep()))
  })

  it('never snaps a dragged floor to its own corners, but does to the others', () => {
    useHouse.getState().load(floorDoc())
    const point = at(5.3, 5.3)
    expect(land(point, { radius: 0.5 })).toEqual(at(5, 5))
    expect(land(point, { radius: 0.5, exclude: new Set(['f']) })).toEqual(snapToGrid(point, shapeStep()))
  })
})
