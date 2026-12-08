import { BoxGeometry, Group, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three'
import { beforeEach, describe, expect, it } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { pickData } from '../../core/pick'
import { useHouse } from '../../core/store'
import { useUI } from '../../core/ui'
import { doubleClick } from './doubleClick'
import { groupOffset } from './offset'

const floor = { kind: 'floor', id: 'f' } as const
/** straight down at a plan point */
const down = (x: number, z: number) => new Raycaster(new Vector3(x, 10, z), new Vector3(0, -1, 0))
const press = () => ({ selection: floor, doc: useHouse.getState().doc, placing: false })
const nodes = () => useHouse.getState().doc.floors.f.nodes

beforeEach(() => {
  const doc = emptyDoc()
  doc.floors.f = {
    id: 'f',
    levelId: 'ground',
    nodes: [
      { x: 0, z: 0 },
      { x: 4, z: 0 },
      { x: 4, z: 4 },
      { x: 0, z: 4 },
    ],
    finish: { kind: 'oak', color: 'sand' },
    height: 0,
    sideFinish: { kind: 'plaster', color: 'chalk' },
  }
  doc.walls.w = {
    id: 'w',
    levelId: 'ground',
    a: { x: 0, z: 8 },
    b: { x: 4, z: 8 },
    bulge: 0,
    finish: { left: { kind: 'plaster', color: 'chalk' }, right: { kind: 'plaster', color: 'chalk' } },
  }
  useHouse.getState().load(doc)
  // Points are added in edit mode only (SPEC v9 Q7).
  useUI.setState({ tool: 'select', editing: true, activeLevelId: 'ground', selection: null, selected: [] })
})

describe('a double-click', () => {
  it('adds a point to the shape that was selected before it, and keeps it selected', () => {
    doubleClick(press(), down(2, -0.2), new Group())
    expect(nodes()).toHaveLength(5)
    expect(useUI.getState().selection).toEqual(floor)
  })

  it('leaves a hovered node alone', () => {
    useUI.setState({ hoveredNode: { kind: 'floor', id: 'f', index: 0 } })
    doubleClick(press(), down(0.2, 0), new Group())
    expect(nodes()).toHaveLength(4)
  })

  it('splits the wall under the pointer', () => {
    const mesh = new Mesh(new BoxGeometry(4, 3, 0.15), new MeshBasicMaterial())
    mesh.position.set(2, 1.5, 8)
    mesh.userData = pickData({ selection: { kind: 'wall', id: 'w' } })
    const scene = new Group().add(mesh)
    scene.updateMatrixWorld()
    doubleClick(press(), down(2, 8), scene)
    expect(Object.keys(useHouse.getState().doc.walls)).toHaveLength(2)
  })

  it('adds no point and splits no wall out of edit mode', () => {
    useUI.setState({ editing: false })
    const mesh = new Mesh(new BoxGeometry(4, 3, 0.15), new MeshBasicMaterial())
    mesh.position.set(2, 1.5, 8)
    mesh.userData = pickData({ selection: { kind: 'wall', id: 'w' } })
    const scene = new Group().add(mesh)
    scene.updateMatrixWorld()
    doubleClick(press(), down(2, -0.2), new Group())
    doubleClick(press(), down(2, 8), scene)
    expect(nodes()).toHaveLength(4)
    expect(Object.keys(useHouse.getState().doc.walls)).toHaveLength(1)
    expect(useHouse.getState().canUndo).toBe(false)
  })

  it('does nothing when its clicks already changed the house, or placed a group', () => {
    doubleClick({ ...press(), doc: emptyDoc() }, down(2, 0), new Group())
    doubleClick({ ...press(), placing: true }, down(2, 0), new Group())
    expect(nodes()).toHaveLength(4)
  })
})

describe('the offset of a group being placed', () => {
  it('moves its centre to the pointer in 5 cm steps, 1 cm when fine', () => {
    expect(groupOffset({ x: 3.132, z: -1.01 }, { x: 1, z: 1 }, false)).toEqual({ x: 2.15, z: -2 })
    expect(groupOffset({ x: 3.132, z: -1.01 }, { x: 1, z: 1 }, true)).toEqual({ x: 2.13, z: -2.01 })
  })
})
