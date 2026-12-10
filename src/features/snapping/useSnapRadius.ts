// How far, in metres, SNAP_PIXELS reach at a point on screen (SPEC v11 Q4).
import { useThree } from '@react-three/fiber'
import { useCallback } from 'react'
import { PerspectiveCamera, Vector3 } from 'three'
import { metresPerPixel, SNAP_PIXELS } from './objectSnap'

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
