// v19 phase A: a floor's bulges are stored and kept one per edge (SPEC v19 rule 6); drawing them is track F's.
import { beforeEach, describe, expect, it } from 'vitest'
import { ROOF_SLAB_DEFAULT } from './constants'
import { emptyDoc } from './doc'
import { DEFAULT_FINISH } from './finishes'
import { extractGroup, insertClip } from './group'
import { useHouse } from './store'
import type { FloorShape, HouseDoc, Vec2 } from './types'
import { newRoof } from '../features/roofs/room'

const NODES: Vec2[] = [
  { x: 0, z: 0 },
  { x: 4, z: 0 },
  { x: 5, z: 3 },
  { x: 0, z: 4 },
]

const floor = (bulges?: number[]): FloorShape => ({
  id: 'f',
  levelId: 'ground',
  nodes: NODES.map((p) => ({ ...p })),
  ...(bulges ? { bulges } : {}),
  finish: DEFAULT_FINISH.floor('lawn'),
  height: 0,
  sideFinish: DEFAULT_FINISH.wall(),
})

function house(bulges?: number[]): HouseDoc {
  const doc = emptyDoc()
  doc.floors.f = floor(bulges)
  doc.roofs.r = newRoof('r', { nodes: NODES, bulges: bulges ?? [0, 0, 0, 0] }, {
    levelId: 'ground',
    style: 'flat',
    pitchDeg: 35,
    pitchDegB: 35,
    ridgeAlongFirstEdge: true,
    overhang: 0.3,
    baseOffset: 0,
    slabThickness: ROOF_SLAB_DEFAULT,
  })
  return doc
}

describe('a floor mirrored with a group', () => {
  it('takes its bulges along as a roof on the same outline does', () => {
    const doc = house([0, 0.5, -0.25, 0])
    for (const mirror of ['x', 'z'] as const) {
      const picked = [
        { kind: 'floor' as const, id: 'f' },
        { kind: 'roof' as const, id: 'r' },
      ]
      const result = insertClip(doc, extractGroup(doc, picked).clip, { centre: { x: 2, z: 2 }, mirror }, { replace: true })
      if ('error' in result) throw new Error(result.error)
      const { floors, roofs } = result.doc
      expect(floors.f.nodes).toEqual(roofs.r.nodes)
      expect(floors.f.bulges).toEqual(roofs.r.bulges)
      expect(floors.f.bulges).not.toEqual([0, 0.5, -0.25, 0])
    }
  })

  it('stays without bulges when it had none', () => {
    const doc = house()
    const result = insertClip(doc, extractGroup(doc, [{ kind: 'floor', id: 'f' }]).clip, { centre: { x: 2, z: 2 }, mirror: 'x' }, { replace: true })
    if ('error' in result) throw new Error(result.error)
    expect(result.doc.floors.f).not.toHaveProperty('bulges')
  })
})

describe('a floor losing a point', () => {
  beforeEach(() => useHouse.getState().load(house()))

  it('keeps one bulge per edge, the two edges at the point made one straight edge', () => {
    useHouse.getState().load(house([0.2, 0.5, -0.25, 0.1]))
    expect(useHouse.getState().deleteShapeNode('floor', 'f', 2)).toBe(true)
    const f = useHouse.getState().doc.floors.f
    expect(f.nodes).toHaveLength(3)
    expect(f.bulges).toEqual([0.2, 0, 0.1])
  })

  it('drops its bulges once every edge is straight', () => {
    useHouse.getState().load(house([0, 0.5, 0, 0]))
    expect(useHouse.getState().deleteShapeNode('floor', 'f', 2)).toBe(true)
    expect(useHouse.getState().doc.floors.f).not.toHaveProperty('bulges')
  })

  it('stays without bulges when it had none', () => {
    expect(useHouse.getState().deleteShapeNode('floor', 'f', 1)).toBe(true)
    expect(useHouse.getState().doc.floors.f).not.toHaveProperty('bulges')
  })
})
