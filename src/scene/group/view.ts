// The gestures' eyes: page points into the 3D scene and back.
import { Mesh, Plane, Vector2, Vector3, type Camera, type Object3D, type Raycaster, type Scene } from 'three'
import { pickOf } from '../../core/pick'
import type { View } from './gestures'

/**
 * Handles are drawn over everything: either they are painted without a depth test, or (the stair's
 * turn button) they push their own way to the front of the ray with a raycast of their own.
 */
function isHandle(object: Object3D): boolean {
  if (!(object instanceof Mesh)) return false
  if (Object.hasOwn(object, 'raycast') && object.raycast !== Mesh.prototype.raycast) return true
  const material = Array.isArray(object.material) ? object.material[0] : object.material
  return material.depthTest === false
}

interface Three {
  camera: Camera
  scene: Scene
  raycaster: Raycaster
}

type Box = Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>

export function createView(three: () => Three, canvas: () => Box): View {
  const ndc = new Vector2()
  const plane = new Plane(new Vector3(0, 1, 0), 0)
  const hit = new Vector3()
  const aim = (at: { x: number; y: number }) => {
    const { camera, raycaster } = three()
    const box = canvas()
    ndc.set(((at.x - box.left) / box.width) * 2 - 1, -((at.y - box.top) / box.height) * 2 + 1)
    raycaster.setFromCamera(ndc, camera)
    return raycaster
  }
  return {
    under(at) {
      const hits = aim(at).intersectObjects(three().scene.children, true)
      const nearest = hits.find(({ object }) => pickOf(object))
      return {
        // Any handle on the ray: R3F hands it the press even from behind a wall.
        handle: hits.some(({ object }) => isHandle(object)),
        tag: nearest ? pickOf(nearest.object) : null,
        point: nearest ? { x: nearest.point.x, z: nearest.point.z } : null,
      }
    },
    onPlane(at, y) {
      plane.constant = -y
      return aim(at).ray.intersectPlane(plane, hit) ? { x: hit.x, z: hit.z } : null
    },
    project({ x, y, z }) {
      const { camera } = three()
      hit.set(x, y, z).applyMatrix4(camera.matrixWorldInverse)
      // The camera looks down its own -z.
      if (hit.z >= 0) return null
      hit.applyMatrix4(camera.projectionMatrix)
      const box = canvas()
      return { x: box.left + ((hit.x + 1) / 2) * box.width, y: box.top + ((1 - hit.y) / 2) * box.height }
    },
  }
}
