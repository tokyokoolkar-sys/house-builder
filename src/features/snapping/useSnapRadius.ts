// How far, in metres, SNAP_PIXELS reach at a point on screen (SPEC v11 Q4).
import { useThree } from '@react-three/fiber'
import { useCallback } from 'react'
import { PerspectiveCamera, Vector3 } from 'three'
import { SNAP_RADIUS } from '../../core/constants'
import { snapsOff } from '../../core/noSnap'
import { metresPerPixel, SNAP_PIXELS } from './objectSnap'

/** v56 (SPEC v56 rule 14): this near its first point, on screen, a click closes an outline with Alt held */
const CLOSE_PIXELS = 8

const at = new Vector3()

/**
 * A function from a point (plan x, z and its plane's height y) to the snap radius there in metres.
 * Read it inside pointer handlers; it reads the camera as it is at that moment.
 */
export function useSnapRadius(): (x: number, y: number, z: number) => number {
  const camera = useThree((state) => state.camera)
  const height = useThree((state) => state.size.height)
  return useCallback(
    (x: number, y: number, z: number) => {
      const fov = camera instanceof PerspectiveCamera ? camera.fov : 35
      return SNAP_PIXELS * metresPerPixel(camera.position.distanceTo(at.set(x, y, z)), fov, height)
    },
    [camera, height],
  )
}

/** How near its first point, on the plane of height y, a click closes an outline, metres. Read it inside pointer handlers too. */
export function useClosingReach(): (first: { x: number; z: number } | undefined, y: number) => number {
  const radiusAt = useSnapRadius()
  return useCallback((first, y) => (first && snapsOff() ? (radiusAt(first.x, y, first.z) * CLOSE_PIXELS) / SNAP_PIXELS : SNAP_RADIUS), [radiusAt])
}

/**
 * The snap radius in metres at a plan point on a plane of height y, from an R3F pointer event: the event's
 * camera and the canvas it landed on. For drag code that runs outside a component (roof handles, say).
 */
export function eventSnapRadius(
  event: { camera: { position: Vector3 } & Partial<Pick<PerspectiveCamera, 'fov'>>; nativeEvent: { target: EventTarget | null } },
  point: { x: number; z: number },
  y: number,
): number {
  const element = event.nativeEvent.target as Partial<HTMLElement> | null
  const height = element?.clientHeight || window.innerHeight
  return SNAP_PIXELS * metresPerPixel(event.camera.position.distanceTo(at.set(point.x, y, point.z)), event.camera.fov ?? 35, height)
}
