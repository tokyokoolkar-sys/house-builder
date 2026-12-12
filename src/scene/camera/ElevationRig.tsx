import { OrbitControls } from '@react-three/drei'
import { useThree } from '@react-three/fiber'
import { useLayoutEffect, useMemo, useRef, type ComponentRef } from 'react'
import { MOUSE, TOUCH, type OrthographicCamera } from 'three'
import { useHouse } from '../../core/store'
import { useUI, type ElevationSide } from '../../core/ui'
import { setViewSlice, toggleViewRoofs } from '../../features/view/view'
import { ElevationMarks } from './ElevationMarks'
import { elevationFrame, houseBox, type HouseBox } from './framing'
import { fitFrustum, useOrthoCamera } from './orthoRig'

// Middle drag pans and the wheel zooms about the screen's centre; nothing turns the view.
const MOUSE_BUTTONS = { MIDDLE: MOUSE.PAN }
const TOUCHES = { TWO: TOUCH.DOLLY_PAN }

type Controls = ComponentRef<typeof OrbitControls>

// Framed in a layout effect once the controls exist, so nothing is placed on making the camera.
const noPlace = () => null

/** Elevation's camera framing the whole house from this side, its controls looking where it does. */
function frameHouse(camera: OrthographicCamera, controls: Controls | null, box: HouseBox, side: ElevationSide, size: { width: number; height: number }): void {
  fitFrustum(camera, size.width, size.height)
  const frame = elevationFrame(box, side, size.width / size.height, size.width)
  camera.up.set(0, 1, 0)
  camera.position.copy(frame.position)
  camera.lookAt(frame.target)
  camera.zoom = size.width / frame.width
  camera.updateProjectionMatrix()
  if (!controls) return
  controls.target.copy(frame.target)
  controls.update()
}

/** Everything shown whole while looking at an elevation (SPEC v14 rule 8): the top level's slice, and roofs on. */
function showWhole(): void {
  const { viewing } = useUI.getState()
  if (!viewing) return
  setViewSlice(useHouse.getState().doc.levels.at(-1)!.id)
  if (!useUI.getState().viewing?.roofs) toggleViewRoofs()
}

/**
 * The Elevation camera mode (SPEC v14 rule 8): an orthographic camera looking level at the whole house from the side
 * `elevationSide` names, framed with a margin, the ground line just above the screen's bottom. A new side frames
 * again at once. Leaving it puts the orbit camera back as it was.
 */
export function ElevationRig() {
  const { camera } = useOrthoCamera('elevation', noPlace)
  const side = useUI((s) => s.elevationSide)
  const doc = useHouse((s) => s.doc)
  const box = useMemo(() => houseBox(doc), [doc])
  const size = useThree((s) => s.size)
  const controlsRef = useRef<Controls>(null)

  useLayoutEffect(showWhole, [])

  useLayoutEffect(() => frameHouse(camera, controlsRef.current, box, side, size), [camera, box, side, size])

  return (
    <>
      <OrbitControls
        ref={controlsRef}
        camera={camera}
        makeDefault
        enableRotate={false}
        enableDamping={false}
        mouseButtons={MOUSE_BUTTONS}
        touches={TOUCHES}
        zoomSpeed={2.5}
        screenSpacePanning
      />
      <ElevationMarks box={box} side={side} />
    </>
  )
}
