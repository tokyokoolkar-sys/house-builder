import { OrbitControls } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useRef, type ComponentRef } from 'react'
import { MOUSE, PerspectiveCamera, TOUCH, Vector3 } from 'three'
import { activeLevel, stackTop } from '../core/levels'
import { useHouse } from '../core/store'
import { useUI } from '../core/ui'
import { heldKeys, startCameraKeys } from './cameraKeys'
import { refParams, refShot } from './refMode'
import { clampOffset, clampTarget, levelFollowStep, planarMove, verticalMove } from './cameraMove'
import {
  initialTopDown,
  MAX_DISTANCE,
  MAX_POLAR,
  MIN_DISTANCE,
  MIN_POLAR,
  readView,
  stepTopDown,
  TOP_POLAR,
} from './cameraView'

// No LEFT entry and no one-finger touch: those draw and select, never move the camera.
const MOUSE_BUTTONS = { MIDDLE: MOUSE.PAN, RIGHT: MOUSE.ROTATE }
const TOUCHES = { TWO: TOUCH.DOLLY_PAN }
const LOT_CENTRE = new Vector3()
const VIEW_FORWARD = new Vector3()
const SCREEN_UP = new Vector3()

type Controls = ComponentRef<typeof OrbitControls>

function setPolarLimits(controls: Controls, topDown: boolean): void {
  controls.minPolarAngle = topDown ? TOP_POLAR : MIN_POLAR
  controls.maxPolarAngle = topDown ? TOP_POLAR : MAX_POLAR
}

/**
 * Orbit camera around the lot centre, plus the animated top-down toggle (T).
 * The orbit centre rises and falls with the active level's floor, carrying the camera with it.
 */
export function CameraRig() {
  return refParams() ? <RefCamera /> : <OrbitCamera />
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

function OrbitCamera() {
  const controlsRef = useRef<Controls>(null)
  const topDownState = useRef(initialTopDown)
  // How far the orbit centre sits above the active level's floor, set by Q and E.
  const offset = useRef(0)
  const offsetLevel = useRef<string | null>(null)

  // Follows the store, so a remount while looking down is not clamped upwards.
  useLayoutEffect(() => {
    if (controlsRef.current) setPolarLimits(controlsRef.current, useUI.getState().topDown)
  }, [])

  useEffect(() => {
    // The app's test renders this in node, which has no window to listen to.
    if (typeof window === 'undefined') return
    return startCameraKeys()
  }, [])

  // The toggle is read here, not in an effect, so a frame can never finish one
  // move while a newer key press is still waiting for React.
  useFrame(({ camera }, delta) => {
    const controls = controlsRef.current
    if (!controls) return
    const { topDown, activeLevelId } = useUI.getState()
    const doc = useHouse.getState().doc
    const { base } = activeLevel(doc, activeLevelId)

    // A new level starts at its own floor: the follow below then glides the orbit centre there.
    if (offsetLevel.current !== activeLevelId) {
      offsetLevel.current = activeLevelId
      offset.current = 0
    }

    // A top-down move owns the camera until it settles, so keys wait for it too.
    if (!topDownState.current.move) {
      const keys = heldKeys()
      // Ground motion follows the view. The screen's up direction, not world up, is the fallback
      // when the view looks straight down.
      camera.getWorldDirection(VIEW_FORWARD)
      SCREEN_UP.set(0, 1, 0).applyQuaternion(camera.quaternion)
      const ground = planarMove(keys, VIEW_FORWARD, SCREEN_UP, delta)
      const target = controls.target
      const lot = clampTarget(target.x + ground.x, target.z + ground.z)
      const dx = lot.x - target.x
      const dz = lot.z - target.z

      // Moves the orbit centre and camera by the same amount, so the view keeps its angle and distance.
      const nextOffset = clampOffset(offset.current + verticalMove(keys, delta), base, stackTop(doc))
      const dy = nextOffset - offset.current
      offset.current = nextOffset

      if (dx !== 0 || dz !== 0 || dy !== 0) {
        target.x += dx
        target.z += dz
        target.y += dy
        camera.position.x += dx
        camera.position.z += dz
        camera.position.y += dy
        controls.update()
      }
    }

    // Follow the active level: target and camera move up together, so the view's angle and
    // distance stay as they are. The offset keeps keys from being pulled back to the floor.
    const gap = base + offset.current - controls.target.y
    if (!topDownState.current.move && gap !== 0) {
      const step = levelFollowStep(gap, delta)
      controls.target.y += step
      camera.position.y += step
      controls.update()
    }

    const toggled = topDown !== topDownState.current.topDown
    if (!toggled && !topDownState.current.move) return
    if (toggled && !topDownState.current.move) {
      // Spend leftover damping momentum so it cannot nudge the view afterwards.
      // Not mid-move: update() would clamp to the limits of the view left behind.
      controls.enableDamping = false
      controls.update()
      controls.enableDamping = true
      controls.enabled = false
    }

    const current = readView(camera.position, controls.target)
    const { state, view, settled } = stepTopDown(topDownState.current, topDown, current, delta)
    topDownState.current = state
    if (!view) return
    camera.position.setFromSphericalCoords(view.radius, view.polar, view.azimuth).add(view.target)
    camera.lookAt(view.target)
    controls.target.copy(view.target)
    if (!settled) return

    setPolarLimits(controls, topDown)
    controls.enabled = true
    controls.update()
  })

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      target={LOT_CENTRE}
      mouseButtons={MOUSE_BUTTONS}
      touches={TOUCHES}
      minDistance={MIN_DISTANCE}
      maxDistance={MAX_DISTANCE}
      // Default 1 is 5% a notch; 2.5 gives 0.95^2.5 = 0.880, about 12%.
      zoomSpeed={2.5}
      // Pan slides along the ground, so the orbit centre stays on it.
      screenSpacePanning={false}
    />
  )
}
