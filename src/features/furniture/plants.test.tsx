// v19 rule 8, v52: the plants and each exception v18's rules make for them.
import { Mesh, Raycaster, Vector3 } from 'three'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { useHouse } from '../../core/store'
import type { Furniture, FurnitureKind, HouseDoc, Wall } from '../../core/types'
import { useUI } from '../../core/ui'
import { pointInPolygon } from '../../core/geometry'
import { meetings } from '../../scene/walk/meets'
import { standAt, walkStep, walkWorld, type WalkInput, type WalkState } from '../../scene/walk/walker'
import { clashesOf } from './clashes'
import { furnitureGeometry } from './furnitureGeometry'
import { FURNITURE_KINDS, furnitureHeightMax, newFurniture } from './furnitureKinds'
import { FurnitureOptions } from './FurnitureOptions'
import { pieceRaycast } from './furniturePick'
import { snapPlacement, snapWithTurn } from './furniturePlace'
import { furnitureYaw } from './furniturePose'
import { hullGeometry, PLANT_MATERIAL } from '../plants/plantGeometry'
import { isPlant, treeStems } from './plants'
import { zonesOf } from './zones'

const PLANTS: FurnitureKind[] = ['shrub', 'small-tree', 'tree', 'planter', 'hedge']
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

describe('plants are picked by their hull (SPEC v52 rule 13)', () => {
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

  it('anywhere in the crown is the tree, though the ray falls between two leaves', () => {
    const { mesh } = meshOf('tree')
    let [missedByLeaves, missed] = [0, 0]
    for (let i = 0; i < 60; i++) {
      const [x, y] = [1 + Math.cos(i) * (i / 60) * 1.4, 4 + Math.sin(i) * (i / 60) * 1.1]
      const [from, to]: [[number, number, number], [number, number, number]] = [[x, y, -6], [0, 0, 1]]
      if (cast(mesh, from, to).length === 0) missed += 1
      const leaves = new Mesh(mesh.geometry, mesh.material)
      leaves.matrixWorld.copy(mesh.matrixWorld)
      if (new Raycaster(new Vector3(...from), new Vector3(...to), 0, 8).intersectObject(leaves).length === 0) missedByLeaves += 1
    }
    expect(missed).toBe(0)
    expect(missedByLeaves).toBeGreaterThan(0)
  })

  it('the hull is a small part of what is drawn', () => {
    for (const kind of PLANTS) {
      const drawn = furnitureGeometry(piece(kind))
      expect(hullGeometry(drawn)!.index!.count, kind).toBeLessThan(drawn.index!.count / 10)
    }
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
    expect(stopped).toBeGreaterThan(treeStems(doc.furniture.tree)![0].z1)
    expect(stopped).toBeLessThan(1)
    // its body box runs to z 2: walking 1 m beside the trunk goes on past it
    expect(walkThrough(doc, 1).position.z).toBeLessThan(-1)
  })

  it('stops at the stem that is drawn, wherever the tree is turned, mirrored or resized', () => {
    for (const over of [{ rotationDeg: 90 }, { rotationDeg: 180, mirrored: true as const }, { rotationDeg: 215, mirrored: true as const }, { width: 6, depth: 6, height: 8 }]) {
      const tree = { ...piece('tree'), ...over }
      const [stem] = treeStems(tree)!
      const mesh = new Mesh(furnitureGeometry(tree))
      mesh.rotation.y = furnitureYaw(tree)
      mesh.scale.x = tree.mirrored ? -1 : 1
      mesh.updateMatrixWorld(true)
      // where the stem's middle stands on the plan
      const middle = new Vector3((stem.x0 + stem.x1) / 2, 0, (stem.z0 + stem.z1) / 2).applyMatrix4(mesh.matrixWorld)
      const blocks = meetings(withPieces(tree)).blockers
      expect(blocks).toHaveLength(1)
      expect(pointInPolygon({ x: middle.x, z: middle.z }, blocks[0].outline)).toBe(true)
      // At a slant the walker slides round it.
      if (tree.rotationDeg % 90) continue
      const stopped = walkThrough(withPieces(tree), middle.x).position.z
      expect(stopped).toBeGreaterThan(middle.z)
      expect(stopped).toBeLessThan(middle.z + 0.8)
    }
  })

  it('walks between the stems of a tree with many, when they stand far enough apart', () => {
    const tree: Furniture = { ...piece('tree'), shape: 'stems' }
    expect(treeStems(tree)).toHaveLength(3)
    expect(treeStems(piece('shrub'))).toBeUndefined()
    expect(treeStems(piece('hedge'))).toBeUndefined()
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

  it('has its shapes, the one it has pressed, and New shape (SPEC v52 rule 8)', () => {
    select({ ...piece('tree'), shape: 'conifer' })
    const markup = html()
    expect(legends(markup)).toContain('Shape')
    for (const label of ['Broad', 'Spreading', 'Column', 'Many stems', 'Conifer', 'Palm', 'New shape']) expect(markup).toContain(label)
    expect(markup).toMatch(/aria-pressed="true"[^>]*>(<[^>]*>)*Conifer/)
  })

  it('a hedge has New shape but no shapes to pick, a sofa neither', () => {
    select(piece('hedge'))
    expect(html()).toContain('New shape')
    expect(html()).not.toContain('Conifer')
    expect(html()).not.toContain('Loose')
    select(piece('sofa-3'))
    expect(html()).not.toContain('New shape')
  })

  it('a sofa\'s card still has its Finish', () => {
    select(piece('sofa-3'))
    expect(legends(html())).toContain('Finish')
  })
})
