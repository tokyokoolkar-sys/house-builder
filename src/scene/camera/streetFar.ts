// v23 (SPEC v23 S3): the far plane of the perspective camera, Orbit's and Walk's, sized to the street.
import { useThree } from '@react-three/fiber'
import { useEffect } from 'react'
import { PerspectiveCamera } from 'three'
import { useHouse } from '../../core/store'
import { streetFar } from '../cameraView'

/**
 * v23: the perspective camera's far plane follows the street (streetFar), so the far side of the extent is drawn from
 * the farthest the orbit may stand. Set only when it changes: a lot standing alone keeps the canvas's 250.
 */
export function useStreetFar(): void {
  // The camera is three's object, changed in place through the store's getter; the shown one only reruns this.
  const get = useThree((s) => s.get)
  const shown = useThree((s) => s.camera)
  const far = useHouse((s) => streetFar(s.doc))
  useEffect(() => {
    const camera = get().camera
    if (!(camera instanceof PerspectiveCamera) || camera.far === far) return
    camera.far = far
    camera.updateProjectionMatrix()
  }, [get, shown, far])
}
