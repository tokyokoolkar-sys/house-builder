// Where the level arrow stands, and whether a press is on it. Pure but for three's raycaster.
import { Raycaster, Vector2, type Camera, type Object3D } from 'three'
import type { HouseDoc, Id } from '../core/types'
import { curveBounds } from '../features/walls/arc'

/** The middle of the box around the level's walls, bow included; the lot's middle when it has none. */
export function levelCentre(doc: HouseDoc, levelId: Id): { x: number; z: number } {
  const boxes = Object.values(doc.walls)
    .filter((wall) => wall.levelId === levelId)
    .map(curveBounds)
  if (!boxes.length) return { x: 0, z: 0 }
  const min = (key: 'minX' | 'minZ') => Math.min(...boxes.map((box) => box[key]))
  const max = (key: 'maxX' | 'maxZ') => Math.max(...boxes.map((box) => box[key]))
  return { x: (min('minX') + max('maxX')) / 2, z: (min('minZ') + max('maxZ')) / 2 }
}

/** True when the ray through this point of the canvas (-1..1 each way) meets the named object. */
export function rayMeets(root: Object3D, camera: Camera, ndc: { x: number; y: number }, name: string): boolean {
  const target = root.getObjectByName(name)
  if (!target) return false
  const ray = new Raycaster()
  ray.setFromCamera(new Vector2(ndc.x, ndc.y), camera)
  return ray.intersectObject(target).length > 0
}
