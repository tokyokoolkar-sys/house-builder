import { describe, expect, it } from 'vitest'
import { cornerPairs } from '../features/openings/corner'
import { standAt, walkStep, walkWorld, type WalkInput, type WalkState } from '../scene/walk/walker'
import { WALKER_RADIUS } from '../core/constants'
import { referenceHouses } from './referenceHouses'

describe('the v16 reference house', () => {
  const doc = referenceHouses().v16
  const openings = Object.values(doc.openings)
  const walls = Object.values(doc.walls)
  const front = walls.find((w) => w.a.z === 3.5 && w.b.z === 3.5)!
  const right = walls.find((w) => w.a.x === 5 && w.b.x === 5)!

  it('comes after v15 and is built the same every time', () => {
    expect(Object.keys(referenceHouses())).toEqual(['glass-box', 'cottage', 'split-level', 'turned', 'split-house', 'v15', 'v16', 'v17', 'v18', 'v19', 'v21', 'v21-lights', 'v23-street', 'optical-glass', 'v44'])
    // Walls take fresh ids from insertWalls, as in every reference house; everything else has the file's counter ids.
    const counted = (house: typeof doc) =>
      JSON.stringify({ ...house, walls: Object.values(house.walls).map((wall) => ({ ...wall, id: '' })), openings: Object.values(house.openings).map((o) => ({ ...o, wallId: '' })) })
    expect(counted(referenceHouses().v16)).toBe(counted(doc))
  })

  it('has an arched door and an arched window with 2 x 2 panes on the front, and a round glass window', () => {
    const door = openings.find((o) => o.shape === 'arch' && o.fill === 'door')!
    expect(door).toMatchObject({ width: 1, height: 2.4, sill: 0, wallId: front.id })
    expect(door).not.toHaveProperty('rise')
    const arched = openings.find((o) => o.shape === 'arch' && o.fill === 'glass')!
    expect(arched.panes).toEqual({ across: 2, down: 2 })
    expect(arched.wallId).toBe(front.id)
    const round = openings.find((o) => o.shape === 'round')!
    expect(round).toMatchObject({ fill: 'glass', width: 0.9, height: 0.9, wallId: front.id })
  })

  it('has one corner window: two glass openings ending at the front-right corner', () => {
    const pairs = cornerPairs(doc)
    expect(pairs).toHaveLength(1)
    expect(pairs[0].point).toEqual({ x: 5, z: 3.5 })
    expect(pairs[0].members.map((m) => m.wall.id).sort()).toEqual([front.id, right.id].sort())
  })

  it('has a door, a bare hole, an arched window and a round window on a curved garden wall', () => {
    const curved = walls.find((w) => w.bulge !== 0)!
    expect(curved).toBeDefined()
    expect(curved.a.z).toBe(9)
    const holes = openings.filter((o) => o.wallId === curved.id)
    expect(holes.map((o) => o.fill).sort()).toEqual(['door', 'glass', 'glass', 'none'])
    const arched = holes.find((o) => o.shape === 'arch' && o.fill === 'glass')!
    expect(arched).toMatchObject({ width: 1.2, height: 1.6, sill: 0.9 })
    expect(arched.panes).toEqual({ across: 2, down: 2 })
    expect(holes.find((o) => o.shape === 'round' && o.fill === 'glass')).toMatchObject({ width: 0.9, height: 0.9, sill: 1.4 })
  })

  it('has an arched double door in the left wall, under a screen on that wall', () => {
    const left = walls.find((w) => w.a.x === -5 && w.b.x === -5)!
    expect(openings.find((o) => o.fill === 'doubleDoor')).toMatchObject({ shape: 'arch', width: 1.6, height: 2.4, sill: 0, wallId: left.id })
    const screens = Object.values(left.facade ?? {})
    expect(screens.map((f) => f!.kind)).toEqual(['screen'])
    expect(screens[0]).toMatchObject({ size: 0.03, spacing: 0.15 })
  })

  it('has louvres on the outside of the right wall, over no openings, and boards on the back wall', () => {
    const louvres = Object.values(right.facade ?? {})
    expect(louvres).toHaveLength(1)
    expect(louvres[0]).toMatchObject({ kind: 'louvreV' })
    expect(louvres[0]).not.toHaveProperty('overOpenings')
    const back = walls.find((w) => w.a.z === -3.5 && w.b.z === -3.5)!
    expect(Object.values(back.facade ?? {}).map((f) => f!.kind).sort()).toEqual(['boards', 'louvreH'])
  })

  it('has one join of two solid boxes, the planter', () => {
    const shapes = Object.values(doc.shapes)
    const joined = shapes.filter((s) => s.join !== undefined)
    expect(joined).toHaveLength(2)
    expect(joined[0].join).toBe(joined[1].join)
    expect(joined.map((s) => s.kind)).toEqual(['box', 'box'])
    expect(joined.every((s) => s.mode === 'solid')).toBe(true)
  })

  const still: WalkInput = { forward: false, back: false, left: false, right: false, run: false, look: { dx: 0, dy: 0 } }
  const walk = (from: WalkState, seconds: number): WalkState => {
    const world = walkWorld(doc)
    let s = from
    for (let i = 0; i < seconds * 60; i++) s = walkStep(world, s, { ...still, forward: true }, 1 / 60)
    return s
  }

  it('lets the walker through the arched door, and the round window stops it', () => {
    const world = walkWorld(doc)
    const outside = standAt(world, { x: 0, z: 6 })!
    const inside = walk({ ...outside, yaw: 0 }, 10)
    // The louvres on the inside of the back wall (gap 0.05 + depth 0.08) stop the walker short of the wall's face.
    expect(inside.position.z).toBeCloseTo(-3.5 + 0.075 + 0.05 + 0.08 + WALKER_RADIUS, 2)
    const stopped = standAt(world, { x: -2.5, z: 6 })!
    const held = walk({ ...stopped, yaw: 0 }, 10)
    expect(held.position.z).toBeCloseTo(3.5 + 0.075 + WALKER_RADIUS, 2)
  })
})
