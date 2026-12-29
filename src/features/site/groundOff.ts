// v57: a point of the ground outside the lot, where a tool that has no business on the lot itself hears nothing by itself (groundPointer).
import type { ThreeEvent } from '@react-three/fiber'
import { Plane, Vector3 } from 'three'
import { lotOf } from '../../core/lot'
import { useHouse } from '../../core/store'
import type { Vec2 } from '../../core/types'
import { contextExtent } from './street'

const ground = new Plane(new Vector3(0, 1, 0), 0)
const hit = new Vector3()

/** Where the pointer meets the ground, as far as the streets reach; null beyond, and above the horizon. */
export function groundOff({ ray }: Pick<ThreeEvent<PointerEvent | MouseEvent>, 'ray'>): Vec2 | null {
  if (!ray.intersectPlane(ground, hit)) return null
  const { minX, maxX, minZ, maxZ } = contextExtent(lotOf(useHouse.getState().doc))
  return hit.x >= minX && hit.x <= maxX && hit.z >= minZ && hit.z <= maxZ ? { x: hit.x, z: hit.z } : null
}
