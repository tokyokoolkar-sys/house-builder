import { OrbitControls } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useMemo, useRef, type ComponentRef } from 'react'
import { MOUSE, TOUCH, Vector3 } from 'three'
import { activeLevel, stackTop } from '../../core/levels'
import { useHouse } from '../../core/store'
import { useUI } from '../../core/ui'
import { heldKeys, startCameraKeys } from '../cameraKeys'
import { clampOffset, clampTarget, levelFollowStep, planarMove, verticalMove } from '../cameraMove'
import { maxDistance, MAX_POLAR, MIN_DISTANCE, MIN_POLAR } from '../cameraView'
import { createView } from '../group/view'
import { gateOneFinger } from './oneFinger'
import { orbitHeight } from './orthoRig'
import { useStreetFar } from './streetFar'

// No LEFT entry: the left button draws and selects, never moves the camera. One finger is set per press (gateOneFinger).
const MOUSE_BUTTONS = { MIDDLE: MOUSE.PAN, RIGHT: MOUSE.ROTATE }
const LOT_CENTRE = new Vector3()
const VIEW_FORWARD = new Vector3()
const SCREEN_UP = new Vector3()

type Controls = ComponentRef<typeof OrbitControls>

/**
 * The Orbit camera mode (SPEC v14 rule 3): today's camera, orbiting the lot centre. The orbit centre rises and
 * falls with the active level's floor, carrying the camera with it. (The top-down toggle it had is Plan's now.)
 */
export function OrbitRig() {
  const controlsRef = useRef<Controls>(null)
  useStreetFar()
  // How far the orbit centre sits above the active level's floor, set by Q and E, is orbitHeight: it outlives this
  // rig, which remounts on every camera mode change.

  useLayoutEffect(() => {
    const controls = controlsRef.current
    if (!controls) return
    controls.minPolarAngle = MIN_POLAR
    controls.maxPolarAngle = MAX_POLAR
  }, [])

  useEffect(() => {
    // The app's test renders this in node, which has no window to listen to.
    if (typeof window === 'undefined') return
    return startCameraKeys()
  }, [])

  // v20 rule 6: one finger on empty ground turns the view, with Select armed. The rig's own copy of the touches, as
  // the gate changes ONE on every press.
  const touches = useMemo(() => ({ TWO: TOUCH.DOLLY_PAN }), [])
  const get = useThree((s) => s.get)
  useEffect(() => {
    const controls = controlsRef.current
    const element = controls?.domElement
    if (!controls || !element) return
    const canvas = get().gl.domElement
    return gateOneFinger(element, controls, createView(get, () => canvas.getBoundingClientRect()), canvas)
  }, [get])

  useFrame(({ camera }, delta) => {
    const controls = controlsRef.current
    if (!controls) return
    const { activeLevelId } = useUI.getState()
    const doc = useHouse.getState().doc
    const { base } = activeLevel(doc, activeLevelId)

    // A new level starts at its own floor: the follow below then glides the orbit centre there.
    if (orbitHeight.level !== activeLevelId) {
      orbitHeight.level = activeLevelId
      orbitHeight.offset = 0
    }

    const keys = heldKeys()
    // Ground motion follows the view. The screen's up direction, not world up, is the fallback
    // when the view looks straight down.
    camera.getWorldDirection(VIEW_FORWARD)
    SCREEN_UP.set(0, 1, 0).applyQuaternion(camera.quaternion)
    const ground = planarMove(keys, VIEW_FORWARD, SCREEN_UP, delta)
    const target = controls.target
    const lot = clampTarget(doc, target.x + ground.x, target.z + ground.z)
    const dx = lot.x - target.x
    const dz = lot.z - target.z

    // Moves the orbit centre and camera by the same amount, so the view keeps its angle and distance.
    const nextOffset = clampOffset(orbitHeight.offset + verticalMove(keys, delta), base, stackTop(doc))
    const dy = nextOffset - orbitHeight.offset
    orbitHeight.offset = nextOffset

    if (dx !== 0 || dz !== 0 || dy !== 0) {
      target.x += dx
      target.z += dz
      target.y += dy
      camera.position.x += dx
      camera.position.z += dz
      camera.position.y += dy
      controls.update()
    }

    // Follow the active level: target and camera move up together, so the view's angle and
    // distance stay as they are. The offset keeps keys from being pulled back to the floor.
    const gap = base + orbitHeight.offset - controls.target.y
    if (gap !== 0) {
      const step = levelFollowStep(gap, delta)
      controls.target.y += step
      camera.position.y += step
      controls.update()
    }
  })

  // v19: a larger lot lets the camera back off further, to see all of it; v23: a street, to see the street.
  const farthest = useHouse((s) => maxDistance(s.doc))
  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      target={LOT_CENTRE}
      mouseButtons={MOUSE_BUTTONS}
      touches={touches}
      minDistance={MIN_DISTANCE}
      maxDistance={farthest}
      // Default 1 is 5% a notch; 2.5 gives 0.95^2.5 = 0.880, about 12%.
      zoomSpeed={2.5}
      // Pan slides along the ground, so the orbit centre stays on it.
      screenSpacePanning={false}
    />
  )
}
