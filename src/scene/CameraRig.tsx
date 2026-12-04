import { OrbitControls } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useRef, type ComponentRef } from 'react'
import { MOUSE, TOUCH, Vector3 } from 'three'
import { useUI } from '../core/ui'
import {
  easeInOut,
  MAX_DISTANCE,
  MAX_POLAR,
  MIN_DISTANCE,
  MIN_POLAR,
  mixViews,
  readView,
  TOP_POLAR,
  type CameraView,
} from './cameraView'

const TRANSITION_SECONDS = 0.55

// No LEFT entry and no one-finger touch: those draw and select, never move the camera.
const MOUSE_BUTTONS = { MIDDLE: MOUSE.PAN, RIGHT: MOUSE.ROTATE }
const TOUCHES = { TWO: TOUCH.DOLLY_PAN }
const LOT_CENTRE = new Vector3()

type Controls = ComponentRef<typeof OrbitControls>

interface Transition {
  from: CameraView
  to: CameraView
  progress: number
}

function setPolarLimits(controls: Controls, topDown: boolean): void {
  controls.minPolarAngle = topDown ? TOP_POLAR : MIN_POLAR
  controls.maxPolarAngle = topDown ? TOP_POLAR : MAX_POLAR
}

/** Orbit camera around the lot centre, plus the animated top-down toggle (T). */
export function CameraRig() {
  const controlsRef = useRef<Controls>(null)
  const get = useThree((s) => s.get)
  const topDown = useUI((s) => s.topDown)
  const savedView = useRef<CameraView | null>(null)
  const transition = useRef<Transition | null>(null)

  useEffect(() => {
    const controls = controlsRef.current
    if (!controls) return
    // Nothing to leave on first mount.
    if (!topDown && !savedView.current) {
      setPolarLimits(controls, false)
      return
    }
    // Spend any leftover damping momentum so it cannot nudge the view afterwards.
    controls.enableDamping = false
    controls.update()
    controls.enableDamping = true

    const from = readView(get().camera.position, controls.target)
    let to: CameraView
    if (topDown) {
      // Pressing T again mid-way back keeps the view saved the first time.
      savedView.current ??= from
      to = { ...from, polar: TOP_POLAR }
    } else {
      to = savedView.current!
    }
    controls.enabled = false
    transition.current = { from, to, progress: 0 }
  }, [topDown, get])

  useFrame((state, delta) => {
    const move = transition.current
    const controls = controlsRef.current
    if (!move || !controls) return
    move.progress = Math.min(1, move.progress + delta / TRANSITION_SECONDS)
    const view = mixViews(move.from, move.to, easeInOut(move.progress))
    state.camera.position.setFromSphericalCoords(view.radius, view.polar, view.azimuth).add(view.target)
    state.camera.lookAt(view.target)
    controls.target.copy(view.target)
    if (move.progress < 1) return

    transition.current = null
    const isTop = useUI.getState().topDown
    if (!isTop) savedView.current = null
    setPolarLimits(controls, isTop)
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
      // Pan slides along the ground, so the orbit centre stays on it.
      screenSpacePanning={false}
    />
  )
}
