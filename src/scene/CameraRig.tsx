import { OrbitControls } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useLayoutEffect, useRef, type ComponentRef } from 'react'
import { MOUSE, TOUCH, Vector3 } from 'three'
import { useUI } from '../core/ui'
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

type Controls = ComponentRef<typeof OrbitControls>

function setPolarLimits(controls: Controls, topDown: boolean): void {
  controls.minPolarAngle = topDown ? TOP_POLAR : MIN_POLAR
  controls.maxPolarAngle = topDown ? TOP_POLAR : MAX_POLAR
}

/** Orbit camera around the lot centre, plus the animated top-down toggle (T). */
export function CameraRig() {
  const controlsRef = useRef<Controls>(null)
  const topDownState = useRef(initialTopDown)

  // Follows the store, so a remount while looking down is not clamped upwards.
  useLayoutEffect(() => {
    if (controlsRef.current) setPolarLimits(controlsRef.current, useUI.getState().topDown)
  }, [])

  // The toggle is read here, not in an effect, so a frame can never finish one
  // move while a newer key press is still waiting for React.
  useFrame(({ camera }, delta) => {
    const controls = controlsRef.current
    if (!controls) return
    const { topDown } = useUI.getState()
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
