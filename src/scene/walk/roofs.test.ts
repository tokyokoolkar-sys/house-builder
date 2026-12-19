import { describe, expect, it } from 'vitest'
import { DEFAULT_FINISH } from '../../core/finishes'
import { emptyDoc } from '../../core/doc'
import { GROUND_LEVEL_ID, OPENING_PRESETS, PARAPET_THICKNESS, STEP_UP, WALKER_RADIUS } from '../../core/constants'
import { levelBase, levelTop } from '../../core/levels'
import type { FreeShape, HouseDoc, RoofShape, Vec2, Wall } from '../../core/types'
import { freeEdgeRailings } from '../../features/railings/railingPlace'
import { flatRoofOutline, roofSurfaceAt } from '../../features/roofs/surface'
import { walkStep, walkWorld, type WalkInput, type WalkState } from './walker'

const still: WalkInput = { forward: false, back: false, left: false, right: false, run: false, look: { dx: 0, dy: 0 } }
const towards = (dx: number, dz: number) => Math.atan2(-dx, -dz)
const at = (x: number, z: number): Vec2 => ({ x, z })
const finish = DEFAULT_FINISH.wall()
const rect = (x0: number, z0: number, x1: number, z1: number) => [at(x0, z0), at(x1, z0), at(x1, z1), at(x0, z1)]
const loop = (levelId: string, prefix: string, points: Vec2[]): Wall[] =>
  points.map((p, i) => ({ id: prefix + i, levelId, a: p, b: points[(i + 1) % points.length], bulge: 0, finish: { left: finish, right: finish } }))

function walk(doc: HouseDoc, state: WalkState, seconds: number, seen: (s: WalkState) => void = () => {}): WalkState {
  const world = walkWorld(doc)
  let s = state
  for (let i = 0; i < Math.round(seconds * 60); i++) {
    s = walkStep(world, s, { ...still, forward: true }, 1 / 60)
    seen(s)
  }
  return s
}

function flatRoof(id: string, levelId: string, nodes: Vec2[], baseOffset: number): RoofShape {
  return {
    id, levelId, nodes, bulges: nodes.map(() => 0), style: 'flat', pitchDeg: 35, pitchDegB: 35, ridgeAlongFirstEdge: true,
    overhangs: nodes.map(() => 0), baseOffset, slabThickness: 0.2, slopes: DEFAULT_FINISH.slopes(true), ends: DEFAULT_FINISH.ends(true),
  }
}

/**
 * The user's case: a ground block (x -4..0) with an upper floor over it, and beside it a ground room (x 0..4) whose
 * flat roof is a deck, its top exactly STEP_UP over the upper floor. Upstairs the wall towards the deck has a door.
 */
function deckHouse(): HouseDoc {
  const doc = emptyDoc()
  doc.levels.push({ id: 'up', height: 2.6 })
  const walls = [...loop(GROUND_LEVEL_ID, 'g', rect(-4, -3, 0, 3)), ...loop(GROUND_LEVEL_ID, 'd', rect(0, -3, 4, 3)).filter((w) => w.a.x !== 0 || w.b.x !== 0)]
  const upper = loop('up', 'u', rect(-4, -3, 0, 3))
  for (const wall of [...walls, ...upper]) doc.walls[wall.id] = wall
  const door = upper.find((w) => w.a.x === 0 && w.b.x === 0)!
  const spec = structuredClone(OPENING_PRESETS.door)
  doc.openings.door = { ...spec, id: 'door', wallId: door.id, offset: 3, flip: false, frame: DEFAULT_FINISH.frame(spec.style), leaf: DEFAULT_FINISH.leaf() }
  doc.floors.f = { id: 'f', levelId: 'up', nodes: rect(-4, -3, 0, 3), finish: DEFAULT_FINISH.floor('oak'), height: 0, sideFinish: finish }
  const deck = flatRoof('deck', GROUND_LEVEL_ID, rect(0, -3, 4, 3), 0)
  deck.baseOffset = levelBase(doc, 'up') + STEP_UP - deck.slabThickness - levelTop(doc, GROUND_LEVEL_ID)
  doc.roofs.deck = deck
  return doc
}

const upstairs = (doc: HouseDoc, x = -2, z = 0): WalkState => ({ position: { x, y: levelBase(doc, 'up'), z }, yaw: towards(1, 0), pitch: 0, falling: 0 })
const cut = (id: string, centre: Vec2, size: { x: number; y: number; z: number }, lift: number): FreeShape => ({
  id, levelId: GROUND_LEVEL_ID, kind: 'box', mode: 'cut', at: centre, lift, size, rotation: { yaw: 0, pitch: 0, roll: 0 }, finish,
})

describe('the walker and roofs (v15: flat roofs are walked on, pitched ones stop it)', () => {
  it('steps out from upstairs onto a deck exactly STEP_UP higher', () => {
    const doc = deckHouse()
    expect(roofSurfaceAt(doc, doc.roofs.deck, at(2, 0))!.top).toBeCloseTo(levelBase(doc, 'up') + STEP_UP, 9)
    const end = walk(doc, upstairs(doc), 3)
    expect(end.position.x).toBeGreaterThan(1)
    expect(end.position.y).toBeCloseTo(levelBase(doc, 'up') + STEP_UP, 9)
  })

  it("stops at the deck's parapet on its free edges", () => {
    const doc = deckHouse()
    const parapets = freeEdgeRailings(doc, { kind: 'roof', id: 'deck' }, () => 'parapet')
    expect(parapets.map((r) => r.kind)).toEqual(['solid'])
    // A new doc, as every commit makes: the walk world is kept per doc.
    const railed: HouseDoc = { ...doc, railings: { parapet: parapets[0] } }
    const end = walk(railed, upstairs(railed), 8)
    // v42 (R2): the parapet's outer face is flush with the deck's rim, its body PARAPET_THICKNESS deep inside it. v43
    // (J3): the rim is the wall's face, no longer 4 mm past it.
    const rim = Math.max(...flatRoofOutline(railed, railed.roofs.deck).map((p) => p.x))
    expect(rim).toBeCloseTo(4.075, 9)
    expect(end.position.x).toBeCloseTo(rim - PARAPET_THICKNESS - WALKER_RADIUS, 3)
    expect(end.position.y).toBeCloseTo(levelBase(doc, 'up') + STEP_UP, 9)
  })

  it('walks off a deck with no parapet and falls to the ground', () => {
    const doc = deckHouse()
    const end = walk(doc, upstairs(doc), 8)
    expect(end.position.x).toBeGreaterThan(4)
    expect(end.position.y).toBe(0)
  })

  it('falls through a hole a cut shape makes in the deck, and stands on the deck beside it', () => {
    const doc = deckHouse()
    doc.shapes.hole = cut('hole', at(2, 0), { x: 1.5, y: 2, z: 1.5 }, 2.5)
    const deckTop = levelBase(doc, 'up') + STEP_UP
    const still2 = (x: number, z: number) => walkStep(walkWorld(doc), { position: { x, y: deckTop, z }, yaw: 0, pitch: 0, falling: 0 }, still, 1 / 60)
    let s = still2(2, 0)
    for (let i = 0; i < 90; i++) s = walkStep(walkWorld(doc), s, still, 1 / 60)
    expect(s.position.y).toBe(0)
    expect(still2(3.5, 2).position.y).toBeCloseTo(deckTop, 9)
  })

  it('is stopped by a pitched roof in its way, and never stands on one', () => {
    const doc = deckHouse()
    doc.roofs.deck = { ...doc.roofs.deck, style: 'gable', baseOffset: 0 }
    const end = walk(doc, upstairs(doc), 4)
    expect(end.position.x).toBeLessThan(0.5)
    expect(end.position.y).toBeCloseTo(levelBase(doc, 'up'), 9)
    // Its slopes are no surface: nothing at any height carries the walker over the roof.
    const world = walkWorld(doc)
    expect(world.surfaces.some((s) => s.minX >= -0.01 && s.maxX <= 4.6 && s.top > levelBase(doc, 'up'))).toBe(false)
  })
})
