// v42 (SPEC v42 R6): a railing placed on an edge stays linked to it and follows it; the link drops, leaving the railing
// as it is, when its part goes, its point count changes, or the railing itself is moved off it.
import { describe, expect, it } from 'vitest'
import { SLAB_THICKNESS } from '../../core/constants'
import { emptyDoc } from '../../core/doc'
import type { FloorShape, HouseDoc, Railing, RailingAlong, RoofShape, Vec2 } from '../../core/types'
import { alongEdge, edgePoints, followEdges } from './railingFollow'

const at = (x: number, z: number): Vec2 => ({ x, z })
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
const railing = (nodes: Vec2[], along?: RailingAlong, patch: Partial<Railing> = {}): Railing => ({
  id: 'r',
  levelId: 'ground',
  nodes,
  kind: 'bars',
  height: 1,
  finish: { kind: 'steel', color: 'graphite' },
  ...(along ? { along } : {}),
  ...patch,
}) as Railing
const square = () => [at(0, 0), at(4, 0), at(4, 3), at(0, 3)]
const onEdge1: RailingAlong = { kind: 'floor', id: 'f', edge: 1 }

/** A house with floor f (the square) and railing r on its edge 1, linked. */
function house(patch: Partial<FloorShape> = {}): HouseDoc {
  const doc = emptyDoc()
  doc.floors.f = floor('f', square(), patch)
  doc.railings.r = railing([at(4, 0), at(4, 3)], onEdge1, patch.height ? { base: patch.height } : {})
  return doc
}

/** One commit's settle: `change` applied to a copy, then the links followed. */
function step(doc: HouseDoc, change: (draft: HouseDoc) => void): HouseDoc {
  const draft = structuredClone(doc)
  change(draft)
  followEdges(doc, draft)
  return draft
}

const close = (v: number) => expect.closeTo(v, 9)

describe('the edge a linked railing stands on (v42 R6)', () => {
  it('a floor’s straight edge: its two nodes, on the floor’s level, at its top', () => {
    expect(alongEdge(house(), onEdge1)).toEqual({ levelId: 'ground', nodes: [at(4, 0), at(4, 3)], base: 0 })
    expect(alongEdge(house({ height: 0.6 }), onEdge1)?.base).toBe(0.6)
  })

  it('a curved edge: sampled as walls are, from its node to the next, bulging out', () => {
    const points = edgePoints(square(), [0, 0.5, 0, 0], 1)
    expect(points.length).toBeGreaterThan(4)
    expect(points[0]).toEqual(at(4, 0))
    expect(points.at(-1)).toEqual(at(4, 3))
    expect(Math.max(...points.map((p) => p.x))).toBeGreaterThan(4.4)
  })

  it('a flat roof’s edge: pushed out by its overhang, as its parapet stands, at the roof’s top', () => {
    const doc = emptyDoc()
    doc.roofs.t = flatRoof('t', [at(0, 0), at(4, 0), at(4, 4), at(0, 4)], { overhangs: [0.3, 0.3, 0.3, 0.3] })
    const edge = alongEdge(doc, { kind: 'roof', id: 't', edge: 0 })!
    expect(edge.nodes).toEqual([{ x: close(-0.3), z: close(-0.3) }, { x: close(4.3), z: close(-0.3) }])
    expect(edge.base).toBeCloseTo(doc.levels[0].height + SLAB_THICKNESS, 9)
    // A pitched roof has no such edge.
    doc.roofs.t.style = 'gable'
    expect(alongEdge(doc, { kind: 'roof', id: 't', edge: 0 })).toBeNull()
  })

  it('no edge past the outline’s last, nor of a part that is gone', () => {
    expect(alongEdge(house(), { kind: 'floor', id: 'f', edge: 4 })).toBeNull()
    expect(alongEdge(house(), { kind: 'floor', id: 'gone', edge: 0 })).toBeNull()
  })
})

describe('a linked railing follows its edge (v42 R6)', () => {
  it('a node of its edge moved: rewritten onto the edge in the same step', () => {
    const next = step(house(), (d) => void (d.floors.f.nodes[2] = at(5, 3)))
    expect(next.railings.r.nodes).toEqual([at(4, 0), at(5, 3)])
    expect(next.railings.r.along).toEqual(onEdge1)
  })

  it('a bend put on its edge: follows the curve', () => {
    const next = step(house(), (d) => void (d.floors.f.bulges = [0, 0.5, 0, 0]))
    expect(next.railings.r.nodes).toEqual(edgePoints(square(), [0, 0.5, 0, 0], 1))
  })

  it('its platform raised: its base goes with the top', () => {
    const next = step(house({ height: 0.6 }), (d) => void (d.floors.f.height = 0.9))
    expect(next.railings.r.base).toBe(0.9)
  })

  it('its platform raised: one standing above its top keeps its height above it (review)', () => {
    const doc = house({ height: 0.5 })
    doc.railings.r.base = 0.7
    expect(step(doc, (d) => void (d.floors.f.height = 0.6)).railings.r.base).toBeCloseTo(0.8, 9)
  })

  it('an unrelated change leaves it as it is', () => {
    const doc = house()
    const next = step(doc, (d) => void (d.floors.g = floor('g', [at(10, 10), at(11, 10), at(11, 11)])))
    expect(next.railings.r).toEqual(doc.railings.r)
  })

  it('moved, turned or mirrored with its floor in one step: stays linked', () => {
    const moved = step(house(), (d) => {
      d.floors.f.nodes = d.floors.f.nodes.map((p) => at(p.x + 2, p.z + 1))
      d.railings.r.nodes = d.railings.r.nodes.map((p) => at(p.x + 2, p.z + 1))
    })
    expect(moved.railings.r.along).toEqual(onEdge1)
    // Mirrored, the railing runs its edge the other way: still on it, and it keeps its own direction.
    const mirrored = step(house(), (d) => {
      d.floors.f.nodes = [at(0, 0), at(0, 3), at(4, 3), at(4, 0)]
      d.railings.r.nodes = [at(4, 0), at(4, 3)]
      d.railings.r.along = { kind: 'floor', id: 'f', edge: 2 }
    })
    expect(mirrored.railings.r).toMatchObject({ nodes: [at(4, 0), at(4, 3)], along: { edge: 2 } })
  })
})

describe('the link drops, the railing staying as it is (v42 R6)', () => {
  it('when one of the railing’s own points is dragged', () => {
    const next = step(house(), (d) => void (d.railings.r.nodes[1] = at(4, 2)))
    expect(next.railings.r.nodes).toEqual([at(4, 0), at(4, 2)])
    expect(next.railings.r.along).toBeUndefined()
  })

  it('when its floor is deleted', () => {
    const next = step(house(), (d) => void delete d.floors.f)
    expect(next.railings.r).toMatchObject({ nodes: [at(4, 0), at(4, 3)] })
    expect(next.railings.r.along).toBeUndefined()
  })

  it('when its floor’s point count changes, even where its edge moved', () => {
    const next = step(house(), (d) => void d.floors.f.nodes.splice(2, 0, at(5, 1.5)))
    expect(next.railings.r.nodes).toEqual([at(4, 0), at(4, 3)])
    expect(next.railings.r.along).toBeUndefined()
  })

  it('when its roof stops being flat', () => {
    const doc = emptyDoc()
    doc.roofs.t = flatRoof('t', square())
    doc.railings.r = railing([at(4, 0), at(4, 3)], { kind: 'roof', id: 't', edge: 1 }, { base: 3.2 })
    expect(step(doc, (d) => void (d.roofs.t.style = 'hip')).railings.r.along).toBeUndefined()
  })

  it('when it is on another level than its part (a level duplicated, say)', () => {
    const doc = house()
    doc.levels.push({ id: 'l1', height: 3 })
    const next = step(doc, (d) => void (d.railings.copy = { ...structuredClone(d.railings.r), id: 'copy', levelId: 'l1' }))
    expect(next.railings.copy.along).toBeUndefined()
    expect(next.railings.r.along).toEqual(onEdge1)
  })

  it('when it is placed or pasted off its edge; placed on it, it stays linked', () => {
    const doc = emptyDoc()
    doc.floors.f = floor('f', square())
    const off = step(doc, (d) => void (d.railings.r = railing([at(4.5, 0), at(4.5, 3)], onEdge1)))
    expect(off.railings.r.along).toBeUndefined()
    const on = step(doc, (d) => void (d.railings.r = railing([at(4, 0), at(4, 3)], onEdge1)))
    expect(on.railings.r.along).toEqual(onEdge1)
  })

  it('with no step before it (a doc opened): kept only where the railing lies on its edge, and nothing moves', () => {
    const gone = house()
    delete gone.floors.f
    followEdges(null, gone)
    expect(gone.railings.r.along).toBeUndefined()
    const off = house()
    off.railings.r.nodes = [at(4.1, 0), at(4.1, 3)]
    followEdges(null, off)
    expect(off.railings.r).toMatchObject({ nodes: [at(4.1, 0), at(4.1, 3)] })
    expect(off.railings.r.along).toBeUndefined()
    const on = house()
    followEdges(null, on)
    expect(on.railings.r.along).toEqual(onEdge1)
  })
})
