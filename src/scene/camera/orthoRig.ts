// What Plan and Elevation share (SPEC v14 rules 7 and 8): an orthographic camera that stands in for the orbit
// camera while the mode is on, and the orbit view kept on leaving Orbit, put back exactly on coming back to it.
import { useStore, type RootState } from '@react-three/fiber'
import { useLayoutEffect, useState } from 'react'
import { OrthographicCamera, PerspectiveCamera, Vector3, type Camera } from 'three'
import type { CameraMode } from '../../core/types'
import { useUI } from '../../core/ui'

type Store = ReturnType<typeof useStore>

/** The orbit camera as it was on leaving Orbit. */
export interface KeptOrbit {
  camera: Camera
  position: Vector3
  target: Vector3
  zoom: number
  /** the orbit rig's controls then: the new rig's controls are another object */
  controls: unknown
}

interface TargetControls {
  object: Camera
  target: Vector3
  update: () => void
}

const hasTarget = (controls: unknown): controls is TargetControls =>
  typeof controls === 'object' && controls !== null && 'target' in controls && 'object' in controls

// The mode before the current one: a rig mounting after Orbit finds the orbit rig still in place, and keeps it.
let mode: CameraMode = useUI.getState().cameraMode
let previous: CameraMode = mode
useUI.subscribe((s) => {
  if (s.cameraMode === mode) return
  previous = mode
  mode = s.cameraMode
})

/**
 * The orbit centre's Q/E height above the active level's floor, and the level it was set on. The orbit rig remounts
 * on every mode change, so it lives here rather than in the rig: a visit to Plan or Elevation keeps it.
 */
export const orbitHeight: { level: string | null; offset: number } = { level: null, offset: 0 }

let kept: KeptOrbit | null = null
// A restore still waiting for the orbit rig's controls; stopped when another starts.
let waiting: (() => void) | null = null

/**
 * The orbit view, kept when this rig follows Orbit (the orbit rig is still mounted while the next rig renders).
 * After another kept mode (Plan to Elevation), the view kept on leaving Orbit stays.
 */
export function keepOrbit(state: RootState): KeptOrbit | null {
  const { controls, camera } = state
  if (previous === 'orbit' && hasTarget(controls)) {
    const zoom = camera instanceof PerspectiveCamera || camera instanceof OrthographicCamera ? camera.zoom : 1
    kept = { camera, position: camera.position.clone(), target: controls.target.clone(), zoom, controls }
  }
  return kept
}

/** Puts the kept orbit view back: the camera now, the orbit centre once the orbit rig's controls are made. */
export function restoreOrbit(store: Store): void {
  const view = kept
  kept = null
  waiting?.()
  waiting = null
  if (!view) return
  view.camera.position.copy(view.position)
  if (view.camera instanceof PerspectiveCamera) {
    view.camera.zoom = view.zoom
    view.camera.updateProjectionMatrix()
  }
  const apply = (state: RootState): boolean => {
    const { controls } = state
    if (!hasTarget(controls) || controls === view.controls || controls.object !== view.camera) return false
    controls.target.copy(view.target)
    view.camera.position.copy(view.position)
    controls.update()
    return true
  }
  if (apply(store.getState())) return
  const stop = store.subscribe((state) => {
    if (!apply(state)) return
    stop()
    waiting = null
  })
  waiting = stop
}

/** For tests: forget the kept view and the mode history. */
export function resetOrbitMemory(): void {
  kept = null
  waiting?.()
  waiting = null
  mode = previous = useUI.getState().cameraMode
  orbitHeight.level = null
  orbitHeight.offset = 0
}

/** Frustum sides in pixels, as R3F gives a default orthographic camera: the zoom is then pixels per metre. */
export function fitFrustum(camera: OrthographicCamera, width: number, height: number): void {
  camera.left = -width / 2
  camera.right = width / 2
  camera.top = height / 2
  camera.bottom = -height / 2
  camera.updateProjectionMatrix()
}

/**
 * An orthographic camera, the default while `own` is the camera mode. It hands the default back the moment the
 * mode changes (before the next rig renders, so its controls are made for the right camera), and when it unmounts.
 * Coming back to Orbit puts the kept orbit view back.
 */
export function useOrthoCamera<T>(
  own: CameraMode,
  /** places the new camera before anything is made from it; what it returns comes back as `placed` */
  place: (camera: OrthographicCamera, kept: KeptOrbit | null, size: RootState['size']) => T,
): { camera: OrthographicCamera; placed: T } {
  const store = useStore()
  const [made] = useState(() => {
    const state = store.getState()
    const orbit = keepOrbit(state)
    const camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 400)
    fitFrustum(camera, state.size.width, state.size.height)
    return { camera, placed: place(camera, orbit, state.size), before: orbit?.camera ?? state.camera }
  })

  useLayoutEffect(() => {
    const { camera, before } = made
    store.getState().set({ camera: camera as RootState['camera'] })
    let handedBack = false
    const handBack = () => {
      if (handedBack) return
      handedBack = true
      if (store.getState().camera === camera) store.getState().set({ camera: before as RootState['camera'] })
      if (useUI.getState().cameraMode === 'orbit') restoreOrbit(store)
    }
    const stop = useUI.subscribe((s) => {
      if (s.cameraMode !== own) handBack()
    })
    return () => {
      stop()
      handBack()
    }
  }, [made, own, store])

  return { camera: made.camera, placed: made.placed }
}
