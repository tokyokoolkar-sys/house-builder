import { OrbitControls } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useRef, type ComponentRef } from 'react'
import { MOUSE, PerspectiveCamera, TOUCH, Vector3, type Camera, type OrthographicCamera } from 'three'
import { activeLevel, stackTop } from '../../core/levels'
import { useHouse } from '../../core/store'
import { useUI } from '../../core/ui'
import { heldKeys, startCameraKeys } from '../cameraKeys'
import { clampOffset, clampTarget, levelFollowStep, planarMove, verticalMove } from '../cameraMove'
import { START_VIEW, TOP_POLAR } from '../cameraView'
import { orbitWidth, PLAN_EYE, planZoom, planZoomLimits } from './framing'
import { fitFrustum, useOrthoCamera, type KeptOrbit } from './orthoRig'

// Middle drag pans; the left button draws and selects, and the right one does nothing: Plan never turns.
const MOUSE_BUTTONS = { MIDDLE: MOUSE.PAN }
const TOUCHES = { TWO: TOUCH.DOLLY_PAN }
/** the orbit camera's field of view when none is kept (the canvas's own) */
const ORBIT_FOV = 35
const VIEW_FORWARD = new Vector3()
const SCREEN_UP = new Vector3()

type Controls = ComponentRef<typeof OrbitControls>

/**
 * Plan's camera on entering: straight down at the active level's floor, under the orbit centre, as wide as the orbit
 * camera saw there. Returns the point it looks at.
 */
function placePlan(camera: OrthographicCamera, kept: KeptOrbit | null, size: { width: number; height: number }): Vector3 {
  const { doc } = useHouse.getState()
  const { base } = activeLevel(doc, useUI.getState().activeLevelId)
  const from = kept?.target ?? START_VIEW.target
  const distance = kept ? kept.position.distanceTo(kept.target) : START_VIEW.radius
  const fov = kept?.camera instanceof PerspectiveCamera ? kept.camera.fov : ORBIT_FOV
  const centre = new Vector3(from.x, base, from.z)
  // TOP_POLAR towards +z keeps the azimuth, so -z is up the screen.
  camera.position.set(centre.x, base + PLAN_EYE, centre.z + PLAN_EYE * TOP_POLAR)
  camera.up.set(0, 1, 0)
  camera.lookAt(centre)
  camera.zoom = planZoom(size.width, size.height, orbitWidth(distance, fov, size.width / size.height), doc)
  camera.updateProjectionMatrix()
  return centre
}

/** Moves the camera and its looking point together, so the view keeps its place over them. */
function shiftView(camera: Camera, controls: Controls, move: Vector3): void {
  controls.target.add(move)
  camera.position.add(move)
  controls.update()
}

/**
 * The Plan camera mode (SPEC v14 rule 7): an orthographic camera looking straight down at the active level, centred
 * where the orbit camera looked and as wide as it saw there. It pans (middle drag, WASD) and zooms (the wheel), never
 * turns. Leaving it puts the orbit camera back as it was.
 */
export function PlanRig() {
  const { camera, placed: target } = useOrthoCamera('plan', placePlan)
  const size = useThree((s) => s.size)
  const controlsRef = useRef<Controls>(null)
  // How far the looking point sits above the active level's floor, set by Q and E, as Orbit's.
  const offset = useRef(0)
  const offsetLevel = useRef<string | null>(null)

  useLayoutEffect(() => fitFrustum(camera, size.width, size.height), [camera, size.width, size.height])

  useEffect(() => {
    // The app's test renders this in node, which has no window to listen to.
    if (typeof window === 'undefined') return
    return startCameraKeys()
  }, [])

  useFrame(({ camera: shown }, delta) => {
    const controls = controlsRef.current
    if (!controls) return
    const { activeLevelId } = useUI.getState()
    const doc = useHouse.getState().doc
    const { base } = activeLevel(doc, activeLevelId)
    if (offsetLevel.current !== activeLevelId) {
      offsetLevel.current = activeLevelId
      offset.current = 0
    }

    // As Orbit's keys: looking straight down, forward is the screen's up.
    const keys = heldKeys()
    shown.getWorldDirection(VIEW_FORWARD)
    SCREEN_UP.set(0, 1, 0).applyQuaternion(shown.quaternion)
    const ground = planarMove(keys, VIEW_FORWARD, SCREEN_UP, delta)
    const centre = controls.target
    const lot = clampTarget(doc, centre.x + ground.x, centre.z + ground.z)
    const nextOffset = clampOffset(offset.current + verticalMove(keys, delta), base, stackTop(doc))
    const dy = nextOffset - offset.current
    offset.current = nextOffset
    // The looking point follows the active level, as the orbit centre does.
    const follow = levelFollowStep(base + offset.current - (centre.y + dy), delta)
    const move = new Vector3(lot.x - centre.x, dy + follow, lot.z - centre.z)
    if (move.lengthSq() !== 0) shiftView(shown, controls, move)
  })

  const lot = useHouse((s) => s.doc.lot)
  // v23: a street widens Plan's widest view to its extent (SPEC v23 S3).
  const site = useHouse((s) => s.doc.site)
  const [minZoom, maxZoom] = planZoomLimits(size.width, size.height, { lot, site })
  return (
    <OrbitControls
      ref={controlsRef}
      camera={camera}
      makeDefault
      target={target}
      enableRotate={false}
      enableDamping={false}
      mouseButtons={MOUSE_BUTTONS}
      touches={TOUCHES}
      minZoom={minZoom}
      maxZoom={maxZoom}
      zoomSpeed={2.5}
      screenSpacePanning
    />
  )
}
