import { useFrame } from '@react-three/fiber'
import { useRef, type FC } from 'react'
import { PerspectiveCamera } from 'three'
import { useHouse } from '../core/store'
import type { CameraMode } from '../core/types'
import { useUI } from '../core/ui'
import { ElevationRig } from './camera/ElevationRig'
import { OrbitRig } from './camera/OrbitRig'
import { PlanRig } from './camera/PlanRig'
import { WalkRig } from './camera/WalkRig'
import { refParams, refShot } from './refMode'

/** One rig per camera mode (SPEC v14 rule 3), each in its own file. */
const RIGS: Record<CameraMode, FC> = {
  orbit: OrbitRig,
  plan: PlanRig,
  elevation: ElevationRig,
  walk: WalkRig,
}

/** The camera: the rig of the camera mode, or the fixed camera of reference pictures. */
export function CameraRig() {
  const mode = useUI((s) => s.cameraMode)
  if (refParams()) return <RefCamera />
  const Rig = RIGS[mode]
  return <Rig />
}

/** Reference-house mode: a fixed camera per view, no limits and no controls (SPEC v8 Q2). */
function RefCamera() {
  const doc = useHouse((s) => s.doc)
  const frames = useRef(0)
  useFrame(({ camera }) => {
    const params = refParams()
    if (!params) return
    const shot = refShot(doc, params.view)
    camera.position.copy(shot.position)
    camera.lookAt(shot.target)
    if (camera instanceof PerspectiveCamera && camera.fov !== shot.fov) {
      camera.fov = shot.fov
      camera.updateProjectionMatrix()
    }
    // A few frames after the house arrived, the picture is settled (shadows, textures).
    frames.current += 1
    if (frames.current === 30) (globalThis as { refReady?: boolean }).refReady = true
  })
  return null
}
