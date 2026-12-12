// v19 (SPEC rules 5 and 6): curved floors and pools in the house: the walker, standing, group edits, repeats, the
// clipboard, adding and deleting points (as a roof does), snapping, and a pool's water.
import { beforeEach, describe, expect, it } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { DEFAULT_FINISH } from '../../core/finishes'
import { extractGroup, insertClip } from '../../core/group'
import { standingBase } from '../../core/standing'
import { useHouse } from '../../core/store'
import type { FloorFinishKind, FloorShape, HouseDoc, RoofShape, Vec2 } from '../../core/types'
import { addShapePoint } from '../../scene/placing/addPoint'
import { heightAt, walkWorld } from '../../scene/walk/walker'
import { expandRepeats } from '../repeat/expand'
import { snapTargets } from '../snapping/objectSnap'
import { floorOutline } from './floorOutline'
import { WATER_DROP, waterLevel } from './water'

const SQUARE: Vec2[] = [
  { x: -2, z: -2 },
  { x: 2, z: -2 },
  { x: 2, z: 2 },
  { x: -2, z: 2 },
]

const floor = (options: { bulges?: number[]; height?: number; finish?: FloorFinishKind; nodes?: Vec2[] } = {}): FloorShape => ({
  id: 'f',
  levelId: 'ground',
  nodes: (options.nodes ?? SQUARE).map((p) => ({ ...p })),
  ...(options.bulges ? { bulges: options.bulges } : {}),
  finish: DEFAULT_FINISH.floor(options.finish ?? 'paving'),
  height: options.height ?? 0,
  sideFinish: DEFAULT_FINISH.wall(),
})

const plaster = { kind: 'plaster', color: 'chalk' } as const
const roof = (nodes: Vec2[], bulges: number[]): RoofShape => ({
  id: 'r',
  levelId: 'ground',
  nodes: nodes.map((p) => ({ ...p })),
  bulges: [...bulges],
  style: 'flat',
  pitchDeg: 30,
  pitchDegB: 30,
  ridgeAlongFirstEdge: true,
  overhangs: nodes.map(() => 0.1),
  baseOffset: 0,
  slabThickness: 0.2,
  slopes: { kind: 'membrane', color: 'slate' },
  ends: plaster,
})

function house(f: FloorShape): HouseDoc {
  const doc = emptyDoc()
  doc.floors.f = f
  return doc
}

/** The points as a sorted list, so two rings that start at different points compare. */
const sorted = (points: readonly Vec2[]) =>
  points.map((p) => [Math.round(p.x * 1e6) / 1e6 + 0, Math.round(p.z * 1e6) / 1e6 + 0]).sort((p, q) => p[0] - q[0] || p[1] - q[1])

describe('a curved platform', () => {
  // Edge 0 bowed out by 1 m: its arc reaches z = -3, past the chord at z = -2.
  const doc = house(floor({ bulges: [1, 0, 0, 0], height: 0.3 }))

  it('is walked on inside its bulge, and not past it', () => {
    const world = walkWorld(doc)
    expect(heightAt(world, 0, -2.8, 5)).toBeCloseTo(0.3, 6)
    expect(heightAt(world, 0, -3.2, 5)).toBeCloseTo(0, 6)
  })

  it('holds what stands inside its bulge', () => {
    expect(standingBase(doc, 'ground', { x: 0, z: -2.8 })).toBe(0.3)
    expect(standingBase(doc, 'ground', { x: 0, z: -3.2 })).toBe(0)
  })

  it('offers its curved edge\'s middle to the snap, its corners still at its points', () => {
    const targets = snapTargets(doc, 'ground').filter((t) => t.kind === 'point' && t.owner === 'f')
    const mids = targets.filter((t) => t.kind === 'point' && t.mark === 'mid')
    expect(mids).toHaveLength(1)
    expect(mids[0].kind === 'point' && mids[0].at.z).toBeCloseTo(-3, 9)
    expect(targets.filter((t) => t.kind === 'point' && t.mark === 'corner')).toHaveLength(4)
  })
})

describe('a pool', () => {
  it('has water 5 cm under its rim only when it is sunk', () => {
    expect(waterLevel(floor({ finish: 'water', height: -0.6 }))).toBe(-WATER_DROP)
    expect(waterLevel(floor({ finish: 'water', height: 0 }))).toBeNull()
    expect(waterLevel(floor({ finish: 'water', height: 0.3 }))).toBeNull()
    // Too shallow to hold water under the drop.
    expect(waterLevel(floor({ finish: 'water', height: -0.05 }))).toBeNull()
    expect(waterLevel(floor({ finish: 'lawn', height: -0.6 }))).toBeNull()
    expect(waterLevel({ ...floor({ finish: 'water', height: -0.6 }), levelId: 'upper' })).toBeNull()
  })

  it('is stood in on its bottom: the water is no surface to walk on', () => {
    const world = walkWorld(house(floor({ finish: 'water', height: -0.6, bulges: [1, 0, 0, 0] })))
    expect(heightAt(world, 0, 0, 5)).toBeCloseTo(-0.6, 6)
    // Its curved side holds water too: the bottom reaches into the bulge.
    expect(heightAt(world, 0, -2.8, 5)).toBeCloseTo(-0.6, 6)
    expect(world.surfaces.some((s) => Math.abs(s.top + WATER_DROP) < 1e-6)).toBe(false)
  })
})

describe('a curved floor moved, turned and mirrored with a group', () => {
  const doc = house(floor({ bulges: [1, 0, -0.5, 0] }))
  const clip = extractGroup(doc, [{ kind: 'floor', id: 'f' }]).clip
  const place = (placement: Parameters<typeof insertClip>[2]) => {
    const result = insertClip(doc, clip, placement, { replace: true })
    if ('error' in result) throw new Error(result.error)
    return result.doc.floors.f
  }

  it('keeps its bulges when moved and turned, and its drawn curve turns with it', () => {
    expect(place({ centre: { x: 0, z: 0 }, offset: { x: 3, z: 1 } }).bulges).toEqual([1, 0, -0.5, 0])
    const turned = place({ centre: { x: 0, z: 0 }, angle: Math.PI / 2 })
    expect(turned.bulges).toEqual([1, 0, -0.5, 0])
    const ring = floorOutline(doc.floors.f)
    // A quarter turn about 0 takes (x, z) to one of (∓z, ±x); the ring matches one of the two.
    const turns = [ring.map(({ x, z }) => ({ x: -z, z: x })), ring.map(({ x, z }) => ({ x: z, z: -x }))]
    expect(turns.map(sorted)).toContainEqual(sorted(floorOutline(turned)))
  })

  it('draws the mirror image of its curve when mirrored', () => {
    for (const mirror of ['x', 'z'] as const) {
      const mirrored = place({ centre: { x: 0, z: 0 }, mirror })
      const flip = (p: Vec2) => (mirror === 'x' ? { x: -p.x, z: p.z } : { x: p.x, z: -p.z })
      expect(sorted(floorOutline(mirrored))).toEqual(sorted(floorOutline(doc.floors.f).map(flip)))
    }
  })

  it('may not be moved where its curve would leave the lot', () => {
    // The arc reaches 1 m past its chord: 12 - 2 = 10 puts the chord 1 m from the side and the arc right at it.
    const edge = insertClip(doc, clip, { centre: { x: 0, z: 0 }, offset: { x: 0, z: -9.5 } }, { replace: true })
    expect('error' in edge).toBe(true)
  })

  it('pastes with its bulges (the clipboard)', () => {
    const pasted = insertClip(doc, clip, { centre: { x: 0, z: 0 }, offset: { x: 5, z: 0 } }, { freshIds: true })
    if ('error' in pasted) throw new Error(pasted.error)
    const copies = Object.values(pasted.doc.floors).filter((f) => f.id !== 'f')
    expect(copies).toHaveLength(1)
    expect(copies[0].bulges).toEqual([1, 0, -0.5, 0])
  })
})

describe('a repeated curved floor', () => {
  it('gives every copy its bulges', () => {
    const doc = house(floor({ bulges: [1, 0, 0, 0] }))
    doc.repeats.r = { id: 'r', members: [{ kind: 'floor', id: 'f' }], along: { x: 6, y: 0, z: 0 }, count: 3 }
    const copies = Object.values(expandRepeats(doc).floors).filter((f) => f.id !== 'f')
    expect(copies).toHaveLength(2)
    for (const copy of copies) expect(copy.bulges).toEqual([1, 0, 0, 0])
  })
})

describe('points on a curved floor, as on a roof', () => {
  beforeEach(() => {
    const doc = house(floor({ bulges: [1, 0, -0.5, 0.25] }))
    // The same outline as a flat roof, which already has the rules a floor copies.
    doc.roofs.r = roof(SQUARE, [1, 0, -0.5, 0.25])
    useHouse.getState().load(doc)
  })

  it('a point added on a curved edge splits it into two arcs of the same circle', () => {
    expect(addShapePoint('floor', 'f', { x: 1, z: -2.85 })).toBe(true)
    expect(addShapePoint('roof', 'r', { x: 1, z: -2.85 })).toBe(true)
    const { floors, roofs } = useHouse.getState().doc
    expect(floors.f.nodes).toEqual(roofs.r.nodes)
    expect(floors.f.bulges).toEqual(roofs.r.bulges)
    expect(floors.f.bulges).toHaveLength(5)
    // The drawn curve is the one it was.
    for (const p of floorOutline(floors.f).filter((q) => q.z < -2 - 1e-6)) expect(Math.hypot(p.x, p.z + 0.5)).toBeCloseTo(2.5, 6)
  })

  it('a point deleted joins its two edges into one straight edge, as a roof\'s', () => {
    expect(useHouse.getState().deleteShapeNode('floor', 'f', 1)).toBe(true)
    expect(useHouse.getState().deleteShapeNode('roof', 'r', 1)).toBe(true)
    const { floors, roofs } = useHouse.getState().doc
    expect(floors.f.nodes).toEqual(roofs.r.nodes)
    expect(floors.f.bulges).toEqual(roofs.r.bulges)
  })
})
