// v19 rule 8: the plants and each exception v18's rules make for them.
import { Mesh, Raycaster, Vector3 } from 'three'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { useHouse } from '../../core/store'
import type { Furniture, FurnitureKind, HouseDoc, Wall } from '../../core/types'
import { useUI } from '../../core/ui'
import { standAt, walkStep, walkWorld, type WalkInput, type WalkState } from '../../scene/walk/walker'
import { clashesOf } from './clashes'
import { furnitureGeometry } from './furnitureGeometry'
import { FURNITURE_KINDS, furnitureHeightMax, newFurniture } from './furnitureKinds'
import { FurnitureOptions } from './FurnitureOptions'
import { pieceRaycast } from './furniturePick'
import { snapPlacement, snapWithTurn } from './furniturePlace'
import { furnitureYaw } from './furniturePose'
import { isPlant, PLANT_MATERIAL, TREE_TRUNK } from './plants'
import { zonesOf } from './zones'

const PLANTS: FurnitureKind[] = ['shrub', 'small-tree', 'tree', 'planter']
const piece = (kind: FurnitureKind, at = { x: 0, z: 0 }, id = kind): Furniture => ({ ...newFurniture(kind, at, 'ground'), id })
const wall: Wall = {
  id: 'w',
  levelId: 'ground',
  a: { x: -3, z: 0 },
  b: { x: 3, z: 0 },
  bulge: 0,
  finish: { left: { kind: 'plaster', color: 'chalk' }, right: { kind: 'plaster', color: 'chalk' } },
} as Wall

function withPieces(...pieces: Furniture[]): HouseDoc {
  const doc = emptyDoc()
  for (const p of pieces) doc.furniture[p.id] = p
  return doc
}

describe('the Outdoor kinds', () => {
  it('are the plants, and a tree may be 8 m tall', () => {
    expect(PLANTS.every(isPlant)).toBe(true)
    expect(isPlant('sofa-3')).toBe(false)
    expect(furnitureHeightMax('tree')).toBe(8)
    expect(furnitureHeightMax('sofa-3')).toBe(3)
  })

  it('are drawn in vertex colours with one material, as one geometry', () => {
    for (const kind of PLANTS) {
      const { width, depth, height } = FURNITURE_KINDS[kind]
      const g = furnitureGeometry({ kind, width, depth, height })
      expect(g.getAttribute('color'), kind).toBeDefined()
      expect(g.getAttribute('color').count).toBe(g.getAttribute('position').count)
    }
    expect(PLANT_MATERIAL.vertexColors).toBe(true)
  })
})

describe('plants have no clearance zones', () => {
  it.each(PLANTS)('%s', (kind) => expect(zonesOf(piece(kind))).toEqual([]))
})

describe('plants do not snap to walls', () => {
  beforeEach(() => useHouse.getState().load({ ...emptyDoc(), walls: { w: wall } }))

  it('a plant near a wall stands at the pointer, turned as it was', () => {
    const point = { x: 0.5, z: 0.35 }
    expect(snapPlacement(useHouse.getState().doc, 'ground', 'shrub', point, 30)).toEqual({ at: point, rotationDeg: 30, snapped: {} })
    const { placed } = snapWithTurn(useHouse.getState().doc, 'ground', 'tree', point, 90, { turnDeg: 0 })
    expect(placed).toEqual({ at: point, rotationDeg: 90, snapped: {} })
  })

  it('while a sofa there is put against the wall', () => {
    expect(snapPlacement(useHouse.getState().doc, 'ground', 'sofa-3', { x: 0.5, z: 0.5 }, 0).snapped.back).toBe('w')
  })
})

describe('plants are picked by their drawn mesh', () => {
  function meshOf(kind: FurnitureKind) {
    const p = piece(kind, { x: 1, z: 2 })
    const mesh = new Mesh(furnitureGeometry(p))
    mesh.position.set(p.at.x, 0, p.at.z)
    mesh.rotation.y = furnitureYaw(p)
    mesh.raycast = pieceRaycast(p)
    mesh.updateMatrixWorld(true)
    return { mesh, p }
  }
  const cast = (mesh: Mesh, from: [number, number, number], direction: [number, number, number]) =>
    new Raycaster(new Vector3(...from), new Vector3(...direction).normalize()).intersectObject(mesh)

  it('a ray under a tree\'s canopy, away from its trunk, misses it', () => {
    const { mesh } = meshOf('tree')
    // 1 m from the trunk, 0.5 m up: inside the body box, under the canopy
    expect(cast(mesh, [2, 0.5, -3], [0, 0, 1])).toEqual([])
    expect(cast(mesh, [2, 0.5, 2], [0, -1, 0])).toEqual([])
  })

  it('a ray at the trunk or into the canopy hits it', () => {
    const { mesh } = meshOf('tree')
    expect(cast(mesh, [1, 0.5, -3], [0, 0, 1])[0]?.object).toBe(mesh)
    expect(cast(mesh, [2, 10, 2], [0, -1, 0])[0]?.object).toBe(mesh)
  })

  it('other furniture is still picked by its body box', () => {
    const p = piece('wc', { x: 1, z: 2 })
    const mesh = new Mesh(furnitureGeometry(p))
    mesh.position.set(1, 0, 2)
    mesh.raycast = pieceRaycast(p)
    mesh.updateMatrixWorld(true)
    expect(cast(mesh, [1, 5, 2], [0, -1, 0])).toHaveLength(1)
  })
})

describe('plants are left out of clashes both ways', () => {
  it('a plant across a wall and in a sofa\'s zone is not red, and reddens nothing', () => {
    const doc = withPieces(piece('shrub', { x: 0, z: 0 }), piece('tree', { x: 2, z: 0 }), { ...piece('sofa-3', { x: 0, z: 3 }), id: 'sofa' })
    doc.walls.w = wall
    // the sofa's body is inside the tree's canopy box, and the shrub stands across the wall
    doc.furniture.sofa = { ...doc.furniture.sofa, at: { x: 2, z: 1.5 } }
    const clashes = clashesOf(doc, 'ground')
    expect(clashes.bodies.has('shrub')).toBe(false)
    expect(clashes.bodies.has('tree')).toBe(false)
    expect(clashes.bodies.has('sofa')).toBe(false)
    expect(clashes.zones.get('sofa') ?? new Set()).toEqual(new Set())
  })

  it('the same sofa against another sofa is red, so the test above means something', () => {
    const doc = withPieces({ ...piece('sofa-3', { x: 2, z: 1.2 }), id: 'a' }, { ...piece('sofa-3', { x: 2, z: 1.5 }), id: 'sofa' })
    expect(clashesOf(doc, 'ground').bodies.has('sofa')).toBe(true)
  })
})

describe('the walker meets a tree by its trunk, a shrub by its body', () => {
  const still: WalkInput = { forward: false, back: false, left: false, right: false, run: false, look: { dx: 0, dy: 0 } }
  /** Walks from (x, 3) towards -z for three seconds. */
  function walkThrough(doc: HouseDoc, x: number): WalkState {
    const world = walkWorld(doc)
    let s: WalkState = { ...standAt(world, { x, z: 3 })!, yaw: 0 }
    for (let i = 0; i < 180; i++) s = walkStep(world, s, { ...still, forward: true }, 1 / 60)
    return s
  }

  it('stops at the trunk of a tree, and walks on under its canopy beside it', () => {
    const doc = withPieces(piece('tree'))
    const stopped = walkThrough(doc, 0).position.z
    expect(stopped).toBeGreaterThan(TREE_TRUNK / 2)
    expect(stopped).toBeLessThan(1)
    // its body box runs to z 2: walking 1 m beside the trunk goes on past it
    expect(walkThrough(doc, 1).position.z).toBeLessThan(-1)
  })

  it('stops at a shrub\'s whole body', () => {
    const doc = withPieces(piece('shrub'))
    expect(walkThrough(doc, 0.3).position.z).toBeGreaterThan(FURNITURE_KINDS.shrub.depth / 2)
  })
})

describe("a plant's card", () => {
  function html(): string {
    const restore = [useUI, useHouse].map((store) => {
      const first = store.getInitialState() as object
      const saved = { ...first }
      Object.assign(first, store.getState())
      return () => Object.assign(first, saved)
    })
    const markup = renderToStaticMarkup(<FurnitureOptions />)
    restore.forEach((undo) => undo())
    return markup
  }
  const legends = (markup: string) => [...markup.matchAll(/<legend>([^<]*)<\/legend>/g)].map(([, text]) => text)
  const select = (p: Furniture) => {
    useHouse.getState().load(withPieces(p))
    useUI.getState().setSelection({ kind: 'furniture', id: p.id })
  }
  beforeEach(() => useUI.setState({ tool: 'select', editing: false, activeLevelId: 'ground', toasts: [] }))

  it('has its sizes and turn but no Finish', () => {
    select(piece('tree'))
    const fields = legends(html())
    expect(fields).toEqual(expect.arrayContaining(['Width', 'Depth', 'Height', 'Rotation']))
    expect(fields).not.toContain('Finish')
  })

  it('a sofa\'s card still has its Finish', () => {
    select(piece('sofa-3'))
    expect(legends(html())).toContain('Finish')
  })
})
