// v42 (SPEC v42 R6): Edge mode: the edges a click can put a railing on, the one nearest the pointer on screen, and the
// railing a click adds, linked to its edge.
import { beforeEach, describe, expect, it } from 'vitest'
import { SLAB_THICKNESS } from '../../core/constants'
import { emptyDoc } from '../../core/doc'
import { useHouse } from '../../core/store'
import type { FloorShape, HouseDoc, RoofShape, Vec2 } from '../../core/types'
import { useUI } from '../../core/ui'
import { EDGE_TAKEN, addEdgeRailing } from './railingEdit'
import { edgeCandidates, nearestEdge } from './railingEdges'
import { useRailingSettings } from './railingSettings'

const at = (x: number, z: number): Vec2 => ({ x, z })
const square = (x = 0, z = 0) => [at(x, z), at(x + 4, z), at(x + 4, z + 3), at(x, z + 3)]
const floor = (id: string, nodes: Vec2[], patch: Partial<FloorShape> = {}): FloorShape =>
  ({ id, levelId: 'ground', nodes, finish: { kind: 'oak', color: '#b98a5e' }, height: 0, sideFinish: { kind: 'plaster', color: 'chalk' }, ...patch }) as FloorShape
const flatRoof = (id: string, nodes: Vec2[], patch: Partial<RoofShape> = {}): RoofShape => ({
  id,
  levelId: 'ground',
  nodes,
  bulges: nodes.map(() => 0),
  style: 'flat',
  pitchDeg: 35,
  pitchDegB: 35,
  ridgeAlongFirstEdge: true,
  overhangs: nodes.map(() => 0),
  baseOffset: 0,
  slabThickness: SLAB_THICKNESS,
  slopes: { kind: 'membrane', color: '#b9ab97' },
  ends: { kind: 'plaster', color: '#a0927f' },
  ...patch,
})

/** Ground with a platform 0.6 up and a flat roof; a first floor l1 over it. */
function house(): HouseDoc {
  const doc = emptyDoc()
  doc.levels.push({ id: 'l1', height: 3 })
  doc.floors.p = floor('p', square(), { height: 0.6 })
  doc.roofs.t = flatRoof('t', square(10))
  doc.floors.up = { ...floor('up', square(20)), levelId: 'l1' }
  return doc
}

/** Seen from straight above, 10 px a metre: a point's place on screen is its plan place. */
const plan = (x: number, _y: number, z: number) => ({ x: x * 10, y: z * 10 })

describe('the edges Edge mode offers (v42 R6)', () => {
  it('the level’s floors and platforms (at their tops), its flat roofs, and the flat roofs of the level below', () => {
    const doc = house()
    const ground = edgeCandidates(doc, 'ground')
    expect(ground.map((c) => `${c.along.kind}:${c.along.id}:${c.along.edge}`)).toEqual(['floor:p:0', 'floor:p:1', 'floor:p:2', 'floor:p:3', 'roof:t:0', 'roof:t:1', 'roof:t:2', 'roof:t:3'])
    expect(ground[0]).toMatchObject({ levelId: 'ground', base: 0.6, y: 0.6 })
    // Upstairs: its own floor, and the roof of the ground floor, which belongs to the ground floor.
    const up = edgeCandidates(doc, 'l1').map((c) => [c.along.id, c.levelId])
    expect(up).toContainEqual(['up', 'l1'])
    expect(up).toContainEqual(['t', 'ground'])
    expect(up).not.toContainEqual(['p', 'ground'])
  })

  it('the nearest on screen within reach, or none', () => {
    const candidates = edgeCandidates(house(), 'ground')
    // Edge 1 of the platform runs x = 4 (40 px), z 0..3 (0..30 px).
    expect(nearestEdge(candidates, plan, { x: 45, y: 15 })?.along).toEqual({ kind: 'floor', id: 'p', edge: 1 })
    expect(nearestEdge(candidates, plan, { x: 70, y: 15 })).toBeNull()
    // Behind the camera: skipped.
    expect(nearestEdge(candidates, () => null, { x: 40, y: 15 })).toBeNull()
  })
})

describe('a click on an edge (v42 R6)', () => {
  beforeEach(() => {
    useHouse.getState().load(house())
    useRailingSettings.setState({ look: 'plain-solid', height: 1 })
  })

  it('adds one railing of the card’s kind and height along the whole edge, linked, at the part’s top', () => {
    expect(addEdgeRailing({ kind: 'floor', id: 'p', edge: 1 })).toBe(true)
    const [railing] = Object.values(useHouse.getState().doc.railings)
    expect(railing).toMatchObject({ levelId: 'ground', kind: 'solid', height: 1, base: 0.6, nodes: [at(4, 0), at(4, 3)], along: { kind: 'floor', id: 'p', edge: 1 } })
    expect(useHouse.getState().past.at(-1)?.label).toBe('Railing on edge')
  })

  it('on a flat roof: at the roof’s top, on the roof’s level', () => {
    addEdgeRailing({ kind: 'roof', id: 't', edge: 0 })
    const [railing] = Object.values(useHouse.getState().doc.railings)
    expect(railing).toMatchObject({ levelId: 'ground', base: 3 + SLAB_THICKNESS, nodes: [at(10, 0), at(14, 0)] })
  })

  it('a second click on the same edge adds nothing and says why', () => {
    addEdgeRailing({ kind: 'floor', id: 'p', edge: 1 })
    let toast: string | null = null
    const was = useUI.getState().toast
    useUI.setState({ toast: (text: string) => void (toast = text) } as never)
    expect(addEdgeRailing({ kind: 'floor', id: 'p', edge: 1 })).toBe(false)
    useUI.setState({ toast: was } as never)
    expect(toast).toBe(EDGE_TAKEN)
    expect(Object.keys(useHouse.getState().doc.railings)).toHaveLength(1)
  })
})
