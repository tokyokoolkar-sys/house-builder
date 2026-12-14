import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useRef, type RefObject } from 'react'
import { Mesh, Plane, Raycaster, Vector2, Vector3, type Intersection, type Object3D } from 'three'
import { clampToLot } from '../core/lot'
import { useHouse } from '../core/store'
import { useUI } from '../core/ui'

const ground = new Plane(new Vector3(0, 1, 0), 0)
// Reused every frame; useUI.pointerWorld always holds this same object.
const pointer = new Vector3()

function isVisibleMesh({ object }: Intersection): boolean {
  if (!(object instanceof Mesh) || !object.visible) return false
  const material = Array.isArray(object.material) ? object.material[0] : object.material
  return material?.visible === true
}

/** Keeps useUI.pointerWorld on whatever is under the cursor, for depth of field. */
export function PointerTracker({ content }: { content: RefObject<Object3D | null> }) {
  const element = useThree((s) => s.gl.domElement)
  const ndc = useRef(new Vector2())
  const inside = useRef(false)
  const raycaster = useRef(new Raycaster())

  useEffect(() => {
    const move = (event: PointerEvent) => {
      const box = element.getBoundingClientRect()
      ndc.current.set(
        ((event.clientX - box.left) / box.width) * 2 - 1,
        -((event.clientY - box.top) / box.height) * 2 + 1,
      )
      inside.current = true
    }
    const leave = () => {
      inside.current = false
      useUI.setState({ pointerWorld: null })
    }
    element.addEventListener('pointermove', move)
    element.addEventListener('pointerleave', leave)
    return () => {
      element.removeEventListener('pointermove', move)
      element.removeEventListener('pointerleave', leave)
    }
  }, [element])

  useFrame(({ camera }) => {
    if (!inside.current || !content.current) return
    const ray = raycaster.current
    ray.setFromCamera(ndc.current, camera)
    const surface = ray.intersectObject(content.current, true).find(isVisibleMesh)
    if (surface) pointer.copy(surface.point)
    else if (ray.ray.intersectPlane(ground, pointer)) {
      const held = clampToLot(useHouse.getState().doc, pointer)
      pointer.x = held.x
      pointer.z = held.z
    } else return
    // Only the null → point change is a store update; later moves mutate in place.
    if (useUI.getState().pointerWorld !== pointer) useUI.setState({ pointerWorld: pointer })
  })

  return null
}
