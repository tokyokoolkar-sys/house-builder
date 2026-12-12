import { Mesh, Raycaster, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import type { Furniture, FurnitureKind } from '../../core/types'
import { furnitureGeometry } from './furnitureGeometry'
import { FURNITURE_KINDS } from './furnitureKinds'
import { bodyRaycast } from './furniturePick'
import { furnitureYaw } from './furniturePose'

/** A piece's mesh placed as FurnitureMeshes places it, picked by its body. */
function meshOf(kind: FurnitureKind, more: Partial<Furniture> = {}, lift = 0) {
  const { width, depth, height } = FURNITURE_KINDS[kind]
  const piece: Furniture = { id: kind, levelId: 'ground', kind, at: { x: 1, z: 2 }, rotationDeg: 0, width, depth, height, ...more }
  const mesh = new Mesh(furnitureGeometry(piece))
  mesh.position.set(piece.at.x, lift, piece.at.z)
  mesh.rotation.y = furnitureYaw(piece)
  if (piece.mirrored) mesh.scale.x = -1
  mesh.raycast = bodyRaycast(piece)
  mesh.updateMatrixWorld(true)
  return { mesh, piece }
}
const cast = (mesh: Mesh, from: [number, number, number], direction: [number, number, number]) =>
  new Raycaster(new Vector3(...from), new Vector3(...direction).normalize()).intersectObject(mesh)

describe('furniture is picked by its body box (SPEC v18 rule 4)', () => {
  it('a ray straight down into the WC bowl\'s centre hits the WC, at the top of its body', () => {
    const { mesh, piece } = meshOf('wc')
    const [hit, ...rest] = cast(mesh, [1, 5, 2], [0, -1, 0])
    expect(rest).toEqual([])
    expect(hit.object).toBe(mesh)
    expect(hit.point.y).toBeCloseTo(piece.height, 9)
    expect(hit.distance).toBeCloseTo(5 - piece.height, 9)
  })

  it('a ray between a dining chair\'s legs at 0.2 m hits the chair where it enters the body', () => {
    const { mesh, piece } = meshOf('dining-chair', { rotationDeg: 90, mirrored: true }, 0.3)
    // Turned a quarter, its depth lies along x; the ray comes along x, 0.2 m above its floor.
    const [hit] = cast(mesh, [-3, 0.5, 2], [1, 0, 0])
    expect(hit?.object).toBe(mesh)
    expect(hit.point.x).toBeCloseTo(1 - piece.depth / 2, 9)
    expect(hit.point.y).toBeCloseTo(0.5, 9)
  })

  it('a ray beside the body misses', () => {
    const { mesh, piece } = meshOf('wc')
    expect(cast(mesh, [1 + piece.width / 2 + 0.01, 5, 2], [0, -1, 0])).toEqual([])
    expect(cast(mesh, [-3, piece.height + 0.01, 2], [1, 0, 0])).toEqual([])
  })
})
