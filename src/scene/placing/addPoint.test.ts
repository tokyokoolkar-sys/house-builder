import { beforeEach, describe, expect, it } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { useHouse } from '../../core/store'
import type { RoofShape, Vec2, Wall } from '../../core/types'
import { useUI } from '../../core/ui'
import { sampleOutline } from '../../features/roofs/outline'
import { standingProblem } from '../../features/openings/stand'
import { addShapePoint, addWallPoint } from './addPoint'

const plaster = { kind: 'plaster', color: 'chalk' } as const
const roof = (id: string, nodes: Vec2[], bulges: number[], style: RoofShape['style'] = 'flat'): RoofShape => ({
  id,
  levelId: 'ground',
  nodes,
  bulges,
  style,
  pitchDeg: 30,
  pitchDegB: 30,
  ridgeAlongFirstEdge: true,
  overhangs: nodes.map((_, i) => 0.1 * (i + 1)),
  baseOffset: 0,
  slabThickness: 0.2,
  slopes: { kind: 'membrane', color: 'slate' },
  ends: plaster,
})
const square = [
  { x: 0, z: 0 },
  { x: 4, z: 0 },
  { x: 4, z: 4 },
  { x: 0, z: 4 },
]
const wall: Wall = { id: 'w', levelId: 'ground', a: { x: 0, z: 8 }, b: { x: 4, z: 8 }, bulge: 0, finish: { left: plaster, right: { kind: 'brick', color: 'clay' } } }
const house = () => useHouse.getState().doc
const messages = () => useUI.getState().toasts.map((t) => t.message)

beforeEach(() => {
  const doc = emptyDoc()
  doc.roofs.flat = roof('flat', square, [0, 0, 0, 0])
  doc.roofs.gable = roof('gable', square, [0, 0, 0, 0], 'gable')
  // Two half circles of radius 1 about the origin.
  doc.roofs.round = roof('round', [{ x: -1, z: 0 }, { x: 1, z: 0 }], [1, 1])
  doc.roofs.cone = { ...doc.roofs.round, id: 'cone', style: 'cone' }
  doc.walls.w = wall
  doc.openings.o = {
    id: 'o',
    wallId: 'w',
    offset: 3,
    flip: false,
    width: 0.9,
    height: 2.1,
    sill: 0,
    fill: 'door',
    style: 'classic',
    panes: { across: 1, down: 1 },
    frame: { kind: 'wood', color: 'ink' },
    leaf: { kind: 'wood', color: 'ink' },
  }
  useHouse.getState().load(doc)
  useUI.setState({ toasts: [] })
})

describe('a point on a v15 roof (SPEC v15 rules 13, 14)', () => {
  it.each([
    ['shed', 'Shed roofs need exactly 4 points'],
    ['butterfly', 'Butterfly roofs need exactly 4 points'],
  ] as const)('is refused on a %s roof', (style, message) => {
    useHouse.getState().load({ ...house(), roofs: { ...house().roofs, r: roof('r', square, [0, 0, 0, 0], style) } })
    expect(addShapePoint('roof', 'r', { x: 4.2, z: 1 })).toBe(true)
    expect(house().roofs.r.nodes).toHaveLength(4)
    expect(messages()).toContain(message)
  })
})

describe('a point on a shape', () => {
  it('goes on a straight roof edge, both halves keeping its overhang, in one undo step', () => {
    expect(addShapePoint('roof', 'flat', { x: 4.2, z: 1 })).toBe(true)
    const next = house().roofs.flat
    expect(next.nodes[2]).toEqual({ x: 4, z: 1 })
    expect(next.nodes).toHaveLength(5)
    expect(next.bulges).toEqual([0, 0, 0, 0, 0])
    expect(next.overhangs).toEqual([0.1, 0.2, 0.2, 0.30000000000000004, 0.4])
    useHouse.getState().undo()
    expect(house().roofs.flat.nodes).toHaveLength(4)
  })

  it('keeps a curved edge on its circle', () => {
    expect(addShapePoint('roof', 'round', { x: 0, z: -1.1 })).toBe(true)
    const next = house().roofs.round
    expect(next.nodes).toHaveLength(3)
    expect(next.nodes[1].x).toBeCloseTo(0)
    expect(next.nodes[1].z).toBeCloseTo(-1)
    // A quarter circle's sagitta: 1 - cos 45°.
    expect(next.bulges[0]).toBeCloseTo(0.2928932)
    expect(next.bulges[1]).toBeCloseTo(0.2928932)
    expect(next.bulges[2]).toBe(1)
    for (const p of sampleOutline(next.nodes, next.bulges)) expect(Math.hypot(p.x, p.z)).toBeCloseTo(1)
  })

  it.each([
    ['gable', { x: 2, z: 0 }, 'Gable roofs need exactly 4 points'],
    ['cone', { x: 0, z: -1 }, "A cone roof can't gain a point"],
  ])('is refused on a %s', (id, at, message) => {
    expect(addShapePoint('roof', id, at)).toBe(true)
    expect(messages()).toEqual([message])
    expect(useHouse.getState().canUndo).toBe(false)
  })

  it.each([
    ['in the middle', { x: 2, z: 2 }],
    ['on a node', { x: 4, z: 0.02 }],
    ['0.4 m inside an edge', { x: 3.6, z: 2 }],
  ])('is not added %s', (_name, at) => {
    expect(addShapePoint('roof', 'flat', at)).toBe(false)
    expect(useHouse.getState().canUndo).toBe(false)
  })
})

describe('a point in a wall', () => {
  it('splits it, snapped to 0.05 m, both pieces keeping its finishes', () => {
    addWallPoint('w', { x: 1.02, z: 8.1 })
    const walls = Object.values(house().walls)
    expect(walls).toHaveLength(2)
    expect(house().walls.w.b.x).toBeCloseTo(1)
    for (const piece of walls) expect(piece.finish).toEqual(wall.finish)
    const door = house().openings.o
    expect(door.wallId).not.toBe('w')
    expect(door.offset).toBeCloseTo(2)
    useHouse.getState().undo()
    expect(Object.keys(house().walls)).toEqual(['w'])
  })

  // v44 (SPEC v44 F7): a plain split inside a door or window is allowed; it runs on across the joint.
  it('splits inside a door, which then crosses the joint', () => {
    addWallPoint('w', { x: 3, z: 8 })
    expect(messages()).toEqual([])
    expect(Object.keys(house().walls)).toHaveLength(2)
    expect(standingProblem(house(), house().openings.o)).toBeNull()
  })

  it('is refused inside an arch, which crosses no joint', () => {
    useHouse.getState().commit('Arch', (draft) => void Object.assign(draft.openings.o, { shape: 'arch', rise: 0.3 }))
    addWallPoint('w', { x: 3, z: 8 })
    expect(messages()).toEqual(['A door there would not stand: only a rectangle can cross a joint'])
    expect(Object.keys(house().walls)).toEqual(['w'])
  })
})
