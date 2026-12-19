import { describe, expect, it } from 'vitest'
import { levelBase } from '../core/levels'
import { hipFits } from '../features/roofs/pitched'
import { PARAPET_THICKNESS, WALKER_RADIUS } from '../core/constants'
import { flatRoofOutline } from '../features/roofs/surface'
import { walkStep, walkWorld, type WalkInput } from '../scene/walk/walker'
import { referenceHouses } from './referenceHouses'

describe('the v15 reference house', () => {
  const houses = referenceHouses()
  const doc = houses.v15

  it('comes after the older houses (newer versions follow it), and is built the same every time', () => {
    expect(Object.keys(houses).slice(0, 6)).toEqual(['glass-box', 'cottage', 'split-level', 'turned', 'split-house', 'v15'])
    // Walls take fresh ids from insertWalls, as in every reference house; everything else has the file's counter ids.
    const counted = (house: typeof doc) =>
      JSON.stringify({ ...house, walls: Object.values(house.walls).map((wall) => ({ ...wall, id: '' })), openings: Object.values(house.openings).map((o) => ({ ...o, wallId: '' })) })
    expect(counted(referenceHouses().v15)).toBe(counted(doc))
  })

  it('has what v15 brings: a hip roof on an L, a shed with a wall up to it and a window there, railings, handrails', () => {
    const roofs = Object.values(doc.roofs)
    const hip = roofs.find((r) => r.style === 'hip')!
    expect(hip.nodes).toHaveLength(6)
    expect(hipFits(hip.nodes, hip.bulges)).toBe(true)
    const shed = roofs.find((r) => r.style === 'shed')!
    expect(shed.highEdge).toBe(1)
    const raised = Object.values(doc.walls).filter((w) => w.toRoof)
    expect(raised).toHaveLength(1)
    const ground = doc.levels[0].height
    expect(Object.values(doc.openings).some((o) => o.wallId === raised[0].id && o.sill > ground)).toBe(true)
    expect(roofs.filter((r) => r.style === 'flat')).toHaveLength(1)
    const kinds = Object.values(doc.railings).map((r) => r.kind).sort()
    expect(kinds).toContain('solid')
    expect(kinds).toContain('glass')
    expect(Object.values(doc.railings).find((r) => r.kind === 'glass')!.base).toBeCloseTo(1.2, 9)
    const [stair] = Object.values(doc.stairs)
    expect(stair.handrail).toBe('both')
    expect(levelBase(doc, doc.levels[1].id)).toBeGreaterThan(0)
  })

  it('lets the walker out of the upper door onto the terrace deck, where the parapet stops it', () => {
    const still: WalkInput = { forward: false, back: false, left: false, right: false, run: false, look: { dx: 0, dy: 0 } }
    const world = walkWorld(doc)
    const floor = levelBase(doc, doc.levels[1].id)
    let s = { position: { x: 6, y: floor, z: 2 }, yaw: Math.atan2(0, -1), pitch: 0, falling: 0 }
    for (let i = 0; i < 6 * 60; i++) s = walkStep(world, s, { ...still, forward: true }, 1 / 60)
    // v42 (R2): the parapet's outer face is flush with the deck's free rim, its body PARAPET_THICKNESS deep inside it; it
    // used to stand centred on z = 8, 7 cm past the rim. v43 (J3): the rim is the drawn edge itself, no longer 4 mm past.
    const deck = Object.values(doc.roofs).find((r) => r.style === 'flat' && Math.max(...r.nodes.map((p) => p.z)) === 8)!
    const rim = Math.max(...flatRoofOutline(doc, deck).map((p) => p.z))
    expect(rim).toBeCloseTo(8, 9)
    expect(s.position.z).toBeCloseTo(rim - PARAPET_THICKNESS - WALKER_RADIUS, 3)
    expect(s.position.y).toBeCloseTo(floor, 6)
  })
})
