// v21: the light fixtures as furniture (SPEC v21 L1-L4): their kinds, where they hang, and the rules they are left out of.
import { describe, expect, it } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { DEFAULT_FINISH } from '../../core/finishes'
import type { Furniture, FurnitureKind, HouseDoc, Vec2 } from '../../core/types'
import { meetings } from '../../scene/walk/meets'
import { standAt, walkStep, walkWorld, type WalkInput, type WalkState } from '../../scene/walk/walker'
import { docWith } from '../walls/testDocs'
import { clashesOf } from './clashes'
import { furnitureGeometry } from './furnitureGeometry'
import { FURNITURE_KINDS, FURNITURE_ROOMS, hangsFromCeiling, isMounted, newFurniture } from './furnitureKinds'
import { snapPlacement } from './furniturePlace'
import { furnitureCorners, furnitureFoot, furnitureLift } from './furniturePose'
import { LIT_GROUP } from './geometry/massing'
import { zonesOf } from './zones'

const LIGHTS: FurnitureKind[] = ['ceiling-light', 'pendant', 'wall-light', 'floor-lamp', 'table-lamp']

function put(doc: HouseDoc, id: string, kind: FurnitureKind, at: Vec2, change: Partial<Furniture> = {}): Furniture {
  const piece = { ...newFurniture(kind, at, 'ground'), id, ...change }
  doc.furniture[id] = piece
  return piece
}

describe('the light kinds (SPEC v21 L1)', () => {
  it('are in the Lighting group, listed last, at the sizes the SPEC gives', () => {
    expect(FURNITURE_ROOMS.at(-1)).toBe('Lighting')
    for (const kind of LIGHTS) expect(FURNITURE_KINDS[kind].room).toBe('Lighting')
    expect(FURNITURE_KINDS['ceiling-light']).toMatchObject({ width: 0.3, depth: 0.3, height: 0.08, mount: 'ceiling' })
    expect(FURNITURE_KINDS.pendant).toMatchObject({ width: 0.35, depth: 0.35, height: 0.6, mount: 'ceiling' })
    expect(FURNITURE_KINDS['wall-light']).toMatchObject({ width: 0.15, depth: 0.12, height: 0.25, base: 1.8, mount: 'wall' })
    expect(FURNITURE_KINDS['floor-lamp']).toMatchObject({ width: 0.4, depth: 0.4, height: 1.6 })
    expect(FURNITURE_KINDS['floor-lamp'].mount).toBeUndefined()
    expect(FURNITURE_KINDS['table-lamp']).toMatchObject({ width: 0.3, depth: 0.3, height: 0.5, base: 0.75, tuck: true })
    expect(FURNITURE_KINDS['table-lamp'].mount).toBeUndefined()
  })

  it('only the ceiling and wall kinds are mounted, and only the ceiling kinds hang', () => {
    expect(LIGHTS.filter(isMounted)).toEqual(['ceiling-light', 'pendant', 'wall-light'])
    expect(LIGHTS.filter(hangsFromCeiling)).toEqual(['ceiling-light', 'pendant'])
    expect(isMounted('wall-cabinet')).toBe(false)
    expect(isMounted('mystery')).toBe(false)
  })

  it('a wall light snaps to a wall exactly as the wall cabinet does', () => {
    const doc = docWith({ n: [0, 0, 4, 0], w: [0, 0, 0, 3] })
    for (const point of [{ x: 2, z: 0.2 }, { x: 2, z: -0.25 }, { x: 0.25, z: 1.5 }]) {
      const light = snapPlacement(doc, 'ground', 'wall-light', point, 45)
      const size = { width: 0.15, depth: 0.12 }
      const cabinet = snapPlacement(doc, 'ground', 'wall-cabinet', point, 45, undefined, { size })
      expect(light).toEqual(cabinet)
      expect(light.snapped.back).toBeDefined()
    }
    // Flush on the wall's face, facing away from it.
    const placed = snapPlacement(doc, 'ground', 'wall-light', { x: 2, z: 0.2 }, 0)
    expect(placed.rotationDeg).toBe(0)
    expect(Math.min(...furnitureCorners({ ...placed, width: 0.15, depth: 0.12 }).map((p) => p.z))).toBeCloseTo(0.075, 6)
  })

  it('a ceiling fixture does not snap to a wall: it hangs where it is put', () => {
    const doc = docWith({ n: [0, 0, 4, 0] })
    for (const kind of ['ceiling-light', 'pendant'] as const) {
      expect(snapPlacement(doc, 'ground', kind, { x: 2, z: 0.2 }, 30)).toEqual({ at: { x: 2, z: 0.2 }, rotationDeg: 30, snapped: {} })
    }
  })

  it('each fixture body keeps its lit part as the second group; older kinds keep no groups', () => {
    for (const kind of LIGHTS) {
      const info = FURNITURE_KINDS[kind]
      const g = furnitureGeometry({ kind, width: info.width, depth: info.depth, height: info.height })
      expect(g.groups.map((group) => group.materialIndex)).toEqual([0, LIT_GROUP])
      expect(g.groups.every((group) => group.count > 0)).toBe(true)
    }
    expect(furnitureGeometry({ kind: 'bed-double', width: 1.2, depth: 2, height: 1 }).groups).toEqual([])
    expect(furnitureGeometry({ kind: 'wall-cabinet', width: 1.2, depth: 0.35, height: 0.75 }).groups).toEqual([])
  })
})

describe('a ceiling fixture hangs from its level (SPEC v21 L2)', () => {
  it('its bottom is the level height less its own height', () => {
    const doc = emptyDoc()
    const light = put(doc, 'c', 'ceiling-light', { x: 0, z: 0 })
    const pendant = put(doc, 'p', 'pendant', { x: 1, z: 0 })
    const height = doc.levels[0].height
    expect(furnitureLift(doc, light)).toBeCloseTo(height - 0.08, 9)
    expect(furnitureLift(doc, pendant)).toBeCloseTo(height - 0.6, 9)
    expect(furnitureFoot(doc, pendant) + pendant.height).toBeCloseTo(height, 9)
  })

  it('follows a change of the level height, on an upper level too', () => {
    const doc = emptyDoc()
    const light = put(doc, 'c', 'ceiling-light', { x: 0, z: 0 })
    doc.levels[0].height = 2.4
    expect(furnitureLift(doc, light)).toBeCloseTo(2.32, 9)
    doc.levels.push({ id: 'upper', height: 2.6 } as HouseDoc['levels'][number])
    const up = put(doc, 'u', 'pendant', { x: 0, z: 0 }, { levelId: 'upper' })
    expect(furnitureLift(doc, up)).toBeCloseTo(2.0, 9)
  })

  it('ignores its base and the platform or pit under it; a floor lamp does not', () => {
    const doc = emptyDoc()
    const g = doc.levels[0].id
    const height = doc.levels[0].height
    const square = (x: number) => [{ x: x - 1, z: -1 }, { x: x + 1, z: -1 }, { x: x + 1, z: 1 }, { x: x - 1, z: 1 }]
    doc.floors.deck = { id: 'deck', levelId: g, nodes: square(0), finish: DEFAULT_FINISH.floor('deck'), height: 0.5, sideFinish: DEFAULT_FINISH.wall('sand') }
    doc.floors.pit = { id: 'pit', levelId: g, nodes: square(5), finish: DEFAULT_FINISH.floor('water'), height: -1, sideFinish: DEFAULT_FINISH.wall('sand') }
    const lamp = put(doc, 'lamp', 'floor-lamp', { x: 0, z: 0 })
    expect(furnitureLift(doc, lamp)).toBeCloseTo(0.5, 9)
    for (const at of [{ x: 0, z: 0 }, { x: 5, z: 0 }, { x: 9, z: 0 }]) {
      const light = put(doc, 'c', 'ceiling-light', at, { base: 1.2 })
      expect(furnitureLift(doc, light)).toBeCloseTo(height - 0.08, 9)
    }
  })
})

const still: WalkInput = { forward: false, back: false, left: false, right: false, run: false, look: { dx: 0, dy: 0 } }

/** Walks from z 3 towards -z (yaw 0) for three seconds. */
function walkThrough(doc: HouseDoc): WalkState {
  const world = walkWorld(doc)
  let s: WalkState = { ...standAt(world, { x: 0, z: 3 })!, yaw: 0 }
  for (let i = 0; i < 180; i++) s = walkStep(world, s, { ...still, forward: true }, 1 / 60)
  return s
}

describe('ceiling and wall fixtures are left out of the room rules (SPEC v21 L3)', () => {
  it('have no zones', () => {
    for (const kind of ['ceiling-light', 'pendant', 'wall-light'] as const) expect(zonesOf(newFurniture(kind, { x: 0, z: 0 }, 'ground'))).toEqual([])
  })

  it('never clash: a ceiling light over a bed, a pendant over a table, a wall light in a wall', () => {
    const doc = docWith({ n: [0, 0, 4, 0] })
    put(doc, 'bed', 'bed-double', { x: 2, z: 1.2 })
    put(doc, 'light', 'ceiling-light', { x: 2, z: 1.2 })
    put(doc, 'pendant', 'pendant', { x: 2, z: 1.5 }, { height: 2.6 })
    put(doc, 'wall', 'wall-light', { x: 1, z: 0 })
    const found = clashesOf(doc, 'ground')
    expect([...found.bodies]).toEqual([])
    expect([...found.zones.keys()]).toEqual([])
  })

  it('a floor lamp still clashes like other furniture', () => {
    const doc = docWith({ n: [0, 0, 4, 0] })
    put(doc, 'bed', 'bed-double', { x: 2, z: 1.2 })
    put(doc, 'lamp', 'floor-lamp', { x: 2, z: 1.2 })
    expect([...clashesOf(doc, 'ground').bodies].sort()).toEqual(['bed', 'lamp'])
  })

  it('do not stop the walker; a floor lamp does', () => {
    const empty = meetings(emptyDoc()).blockers.length
    for (const kind of ['ceiling-light', 'pendant', 'wall-light'] as const) {
      const doc = emptyDoc()
      // A pendant on a long drop, down to head height.
      put(doc, 'p', kind, { x: 0, z: 0 }, kind === 'pendant' ? { height: 2 } : kind === 'wall-light' ? { base: 1.2 } : {})
      expect(meetings(doc).blockers).toHaveLength(empty)
      expect(walkThrough(doc).position.z).toBeLessThan(-1)
    }
    const doc = emptyDoc()
    put(doc, 'p', 'floor-lamp', { x: 0, z: 0 })
    expect(meetings(doc).blockers).toHaveLength(empty + 1)
    expect(walkThrough(doc).position.z).toBeGreaterThan(0.2)
  })
})
