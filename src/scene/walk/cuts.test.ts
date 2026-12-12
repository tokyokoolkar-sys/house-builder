import { describe, expect, it } from 'vitest'
import { DEFAULT_FINISH } from '../../core/finishes'
import { emptyDoc } from '../../core/doc'
import { STEP_UP, WALKER_HEIGHT, WALKER_RADIUS } from '../../core/constants'
import type { FreeShape, HouseDoc, Vec2 } from '../../core/types'
import { arcLength, pointAt } from '../../features/walls/arc'
import { cutPrisms, cutSolid } from './cuts'
import { meetings } from './meets'
import { area } from './plan'
import { walkStep, walkWorld, type WalkInput, type WalkState } from './walker'

const still: WalkInput = { forward: false, back: false, left: false, right: false, run: false, look: { dx: 0, dy: 0 } }
const towards = (dx: number, dz: number) => Math.atan2(-dx, -dz)
const at = (x: number, y: number, z: number, yaw = 0): WalkState => ({ position: { x, y, z }, yaw, pitch: 0, falling: 0 })

function walk(doc: HouseDoc, state: WalkState, input: Partial<WalkInput>, seconds: number, seen: (s: WalkState) => void = () => {}): WalkState {
  const world = walkWorld(doc)
  let s = state
  for (let i = 0; i < Math.round(seconds * 60); i++) {
    s = walkStep(world, s, { ...still, ...input }, 1 / 60)
    seen(s)
  }
  return s
}
const forward = { forward: true }

const finish = DEFAULT_FINISH.wall()
/** An empty lot with one 10 m wall along x at z 0 (0.15 thick, 3 m tall), and an upper level at 3.2. */
function house(): HouseDoc {
  const doc = emptyDoc()
  doc.levels.push({ id: 'l1', height: 3 })
  doc.walls.w = { id: 'w', levelId: 'ground', a: { x: -5, z: 0 }, b: { x: 5, z: 0 }, bulge: 0, finish: { left: finish, right: finish } }
  return doc
}

function cut(id: string, centre: Vec2, size: { x: number; y: number; z: number }, lift = 0, levelId = 'ground'): FreeShape {
  return { id, levelId, kind: 'box', mode: 'cut', at: centre, lift, size, rotation: { yaw: 0, pitch: 0, roll: 0 }, finish }
}
const withCuts = (doc: HouseDoc, ...cuts: FreeShape[]): HouseDoc => ({ ...doc, shapes: Object.fromEntries(cuts.map((s) => [s.id, s])) })
const doorCut = (lift = 0, height = 2.3) => cut('door', { x: 0, z: 0 }, { x: 1.2, y: height, z: 1 }, lift)

/** At the wall from z 1.5, walking towards -z for 3 s. */
const atWall = (doc: HouseDoc, x = 0) => walk(doc, at(x, 0, 1.5, towards(0, -1)), forward, 3)
const STOPPED = 0.075 + WALKER_RADIUS

/** An upper drawn floor 6 m square on l1. */
function upperFloor(doc: HouseDoc): HouseDoc {
  const nodes = [
    { x: -3, z: -3 },
    { x: 3, z: -3 },
    { x: 3, z: 3 },
    { x: -3, z: 3 },
  ]
  return { ...doc, floors: { f: { id: 'f', levelId: 'l1', nodes, finish: DEFAULT_FINISH.floor('oak'), height: 0, sideFinish: finish } } }
}
const upper = () => upperFloor({ ...house(), walls: {} })

describe('the walker and cuts (SPEC v14 rule 10, "Cuts")', () => {
  it('goes through a cut 1.2 m wide and 2.3 m tall from the floor through a wall', () => {
    expect(atWall(house()).position.z).toBeCloseTo(STOPPED, 4)
    expect(atWall(withCuts(house(), doorCut())).position.z).toBeLessThan(-1)
  })

  it('falls through a 2×5×2 m cut through an upper drawn floor to the floor below, and stands beside it', () => {
    const doc = withCuts(upper(), cut('hole', { x: 0, z: 0 }, { x: 2, y: 5, z: 2 }))
    expect(walk(upper(), at(0, 3.2, 0), still, 0.5).position.y).toBeCloseTo(3.2, 6)
    expect(walk(doc, at(0, 3.2, 0), still, 1.5).position.y).toBe(0)
    // The cut is wholly inside the floor: the rest of it still carries the walker.
    expect(walk(doc, at(2.2, 3.2, 0), still, 1.5).position.y).toBeCloseTo(3.2, 6)
  })

  it('is still stopped by a cut that only takes the top of a wall, or passes above the head', () => {
    expect(atWall(withCuts(house(), doorCut(2, 1.5))).position.z).toBeCloseTo(STOPPED, 4)
    expect(atWall(withCuts(house(), doorCut(1.9, 0.5))).position.z).toBeCloseTo(STOPPED, 4)
  })

  it('steps over what a cut leaves under it when that is a step, and not when it is higher', () => {
    let highest = 0
    const end = walk(withCuts(house(), doorCut(0.2)), at(0, 0, 1.5, towards(0, -1)), forward, 3, (s) => (highest = Math.max(highest, s.position.y)))
    expect(end.position.z).toBeLessThan(-1)
    expect(highest).toBeCloseTo(0.2, 6)
    expect(atWall(withCuts(house(), doorCut(0.4))).position.z).toBeCloseTo(STOPPED, 4)
  })

  it('meets the new face where a cut crosses a wall face, and nothing in the open air of the cut', () => {
    // Takes z 0..0.6 over x -0.6..0.6: the wall's +z half there.
    const doc = withCuts(house(), cut('face', { x: 0, z: 0.3 }, { x: 1.2, y: 2.3, z: 0.6 }))
    expect(atWall(doc).position.z).toBeCloseTo(WALKER_RADIUS, 4)
    // Along the wall at z 0.5, through the cut's outline in open air: nothing there stops it.
    const along = walk(doc, at(-2, 0, 0.5, towards(1, 0)), forward, 2)
    expect(along.position.x).toBeCloseTo(-2 + 2.8, 4)
    expect(along.position.z).toBeCloseTo(0.5, 9)
  })

  it('walks where a solid was when a cut covers it whole', () => {
    const doc = withCuts(house(), cut('all', { x: 0, z: 0 }, { x: 3, y: 4, z: 3 }))
    doc.shapes.box = { ...cut('box', { x: 0, z: 0.8 }, { x: 0.6, y: 1, z: 0.4 }), mode: 'solid' }
    expect(atWall(doc).position.z).toBeLessThan(-1)
    // Without the cut, the box stops it first.
    const boxed = { ...house(), shapes: { box: doc.shapes.box } }
    expect(atWall(boxed).position.z).toBeCloseTo(1 + WALKER_RADIUS, 4)
  })

  it('goes through where two overlapping cuts meet, and not past what they leave', () => {
    const doc = withCuts(house(), cut('a', { x: -0.4, z: 0 }, { x: 0.6, y: 2.3, z: 1 }), cut('b', { x: 0.1, z: 0 }, { x: 0.6, y: 2.3, z: 1 }))
    // Together they open x -0.7..0.4.
    expect(atWall(doc, -0.15).position.z).toBeLessThan(-1)
    expect(atWall(doc, 0.6).position.z).toBeCloseTo(STOPPED, 4)
  })

  it('goes through a cut in a curved wall', () => {
    const doc = house()
    doc.walls.w = { ...doc.walls.w, a: { x: -3, z: 0 }, b: { x: 3, z: 0 }, bulge: 0.4 }
    const mid = pointAt(doc.walls.w, arcLength(doc.walls.w) / 2)
    const plain = walk(doc, at(mid.x, 0, mid.z + 1.5, towards(0, -1)), forward, 3)
    expect(plain.position.z).toBeGreaterThan(mid.z)
    const holed = withCuts(doc, cut('arc', mid, { x: 1.2, y: 2.3, z: 1.2 }))
    expect(walk(holed, at(mid.x, 0, mid.z + 1.5, towards(0, -1)), forward, 3).position.z).toBeLessThan(mid.z - 1)
  })

  it('takes a slab only as the screen does: not with a cut standing on its floor, through it with one ending at it', () => {
    const standing = withCuts(upper(), cut('on', { x: 0, z: 0 }, { x: 2, y: 2.3, z: 2 }, 0, 'l1'))
    expect(walk(standing, at(0, 3.2, 0), still, 1.5).position.y).toBeCloseTo(3.2, 6)
    const ending = withCuts(upper(), cut('up', { x: 0, z: 0 }, { x: 2, y: 3.2, z: 2 }))
    expect(walk(ending, at(0, 3.2, 0), still, 1.5).position.y).toBe(0)
  })

  it('is cut by a hidden cut too, as the screen is', () => {
    expect(atWall(withCuts(house(), { ...doorCut(), hidden: true })).position.z).toBeLessThan(-1)
  })

  it('leaves a solid no cut reaches as it is', () => {
    const solid = { ...area([{ x: 0, z: 0 }, { x: 1, z: 0 }, { x: 1, z: 1 }]), bottom: 0, top: 1 }
    const far = { outline: [{ x: 5, z: 5 }, { x: 6, z: 5 }, { x: 6, z: 6 }], bottom: 0, top: 3, minX: 5, maxX: 6, minZ: 5, maxZ: 6 }
    const parts = cutSolid(solid, [far])
    expect(parts).toHaveLength(1)
    expect(parts[0]).toBe(solid)
  })
})

describe('the walker and cuts: float noise and thresholds', () => {
  /** An upper drawn floor with a 4 m wall on it along x at z 0. */
  function upperWall(): HouseDoc {
    const doc = upper()
    doc.walls.u = { id: 'u', levelId: 'l1', a: { x: -2, z: 0 }, b: { x: 2, z: 0 }, bulge: 0, finish: { left: finish, right: finish } }
    return doc
  }
  const atUpperWall = (doc: HouseDoc) => walk(doc, at(0, 3.2, 1.5, towards(0, -1)), forward, 3)

  it('leaves no film of wall where a cut ends exactly on the wall face', () => {
    const doc = house()
    doc.walls.w = { ...doc.walls.w, a: { x: -5, z: 0.1 }, b: { x: 5, z: 0.1 } }
    // Its +z face is the wall's at z 0.175, which its float32 solid reads a hair short of.
    const holed = withCuts(doc, cut('f', { x: 0, z: (-1 + 0.175) / 2 }, { x: 6, y: 2.3, z: 1.175 }))
    expect(walk(holed, at(0, 0, -1.5, towards(0, 1)), forward, 3).position.z).toBeGreaterThan(1)
    expect(meetings(holed).blockers.filter((b) => b.maxZ - b.minZ < 1e-4 || b.maxX - b.minX < 1e-4)).toEqual([])
  })

  it('is a doorway when the cut is exactly WALKER_HEIGHT tall, on the ground and on an upper level', () => {
    expect(atWall(withCuts(house(), doorCut(0, WALKER_HEIGHT))).position.z).toBeLessThan(-1)
    const holed = withCuts(upperWall(), cut('t', { x: 0, z: 0 }, { x: 1.2, y: WALKER_HEIGHT, z: 1 }, 0, 'l1'))
    let highest = 0
    const end = walk(holed, at(0, 3.2, 1.5, towards(0, -1)), forward, 3, (s) => (highest = Math.max(highest, s.position.y)))
    expect(end.position.z).toBeLessThan(-1)
    expect(highest).toBeCloseTo(3.2, 9)
  })

  it('leaves no piece thinner than a micrometre', () => {
    const holed = withCuts(upperWall(), cut('t', { x: 0, z: 0 }, { x: 1.2, y: WALKER_HEIGHT, z: 1 }, 0, 'l1'), doorCut(0, WALKER_HEIGHT))
    const { blockers, surfaces } = meetings(holed)
    expect([...blockers, ...surfaces].filter((s) => s.top - s.bottom < 1e-6 && s.top > s.bottom - 1)).toEqual([])
  })

  it('steps over what a cut lifted exactly STEP_UP leaves, on the ground and on an upper level', () => {
    expect(atWall(withCuts(house(), doorCut(STEP_UP))).position.z).toBeLessThan(-1)
    expect(atUpperWall(withCuts(upperWall(), cut('s', { x: 0, z: 0 }, { x: 1.2, y: 2.3, z: 1 }, STEP_UP, 'l1'))).position.z).toBeLessThan(-1)
  })

  it('cuts the threshold under a raised door as it cuts the wall', () => {
    const doc = house()
    doc.openings.o = { id: 'o', wallId: 'w', offset: 5, width: 1, height: 2.1, sill: 0.2, flip: false } as HouseDoc['openings'][string]
    let plain = 0
    walk(doc, at(0, 0, 1.5, towards(0, -1)), forward, 3, (s) => (plain = Math.max(plain, s.position.y)))
    expect(plain).toBeCloseTo(0.2, 6)
    let highest = 0
    const end = walk(withCuts(doc, cut('t', { x: 0, z: 0 }, { x: 1.6, y: 2.5, z: 1 })), at(0, 0, 1.5, towards(0, -1)), forward, 3, (s) => (highest = Math.max(highest, s.position.y)))
    expect(end.position.z).toBeLessThan(-1)
    expect(highest).toBe(0)
  })

  it('snaps a prism to the micrometre', () => {
    const [prism] = cutPrisms(withCuts(house(), doorCut(STEP_UP, WALKER_HEIGHT)))
    expect([prism.bottom, prism.top, prism.minZ, prism.maxZ]).toEqual([STEP_UP, STEP_UP + WALKER_HEIGHT, -0.5, 0.5])
  })

  it('slides along a wall face past a small cut wholly inside the wall as it would without it', () => {
    const slide = (doc: HouseDoc) => walk(doc, at(-2, 0, 0.33, towards(1, -0.05)), forward, 2.5).position
    const holed = withCuts(house(), cut('c', { x: 0, z: 0 }, { x: 0.1, y: 2.3, z: 0.1 }))
    expect(meetings(holed).blockers.some((b) => b.holes.length > 0)).toBe(true)
    expect(slide(holed)).toEqual(slide(house()))
  })

  it('opens a wall where cuts meet it edge on edge: as thick as the wall, flush with a face, two sharing an edge', () => {
    expect(atWall(withCuts(house(), cut('x', { x: 0, z: 0 }, { x: 1.2, y: 2.3, z: 0.15 }))).position.z).toBeLessThan(-1)
    expect(atWall(withCuts(house(), cut('y', { x: 0, z: (1 - 0.075) / 2 }, { x: 1.2, y: 2.3, z: 1.075 }))).position.z).toBeLessThan(-1)
    const two = withCuts(house(), cut('a', { x: -0.4, z: 0 }, { x: 0.8, y: 2.3, z: 1 }), cut('b', { x: 0.4, z: 0 }, { x: 0.8, y: 2.3, z: 1 }))
    expect(atWall(two, 0).position.z).toBeLessThan(-1)
  })
})
