// The cream pill of the scene: how large the thing in the hand is, or why it cannot stand there. It lies under the page's panels, so it keeps
// clear of them, and of a message: what it says is never half hidden (SPEC v57 rule 15).
import { Html } from '@react-three/drei'
import { useThree } from '@react-three/fiber'
import { useCallback, useRef, type ReactNode } from 'react'
import { Vector3, type Camera, type Object3D } from 'three'
import { inTheWay, layout } from '../features/bar/barLayout'
import { freePlace } from '../features/bar/freePlace'
import { labelStyle } from '../features/walls/label'
import { toScreen } from './screenPoint'

/** between it and a panel, and to the window's edge */
const GAP = 8
/** from the pointer to the corner of one that stands beside it */
const BESIDE = { x: 18, y: 16 }

const place = new Vector3()

interface SceneLabelProps {
  at: readonly [number, number, number]
  /** right of and under its place, clear of the pointer there; else its middle is there */
  beside?: boolean
  children: ReactNode
}

export function SceneLabel({ at: [x, y, z], beside = false, children }: SceneLabelProps) {
  const invalidate = useThree((s) => s.invalidate)
  // Measured when it changes: reading it in the frame would have the browser lay the page out each time.
  const size = useRef({ width: 0, height: 0 })
  const settle = useCallback(
    (element: HTMLDivElement | null) => {
      if (!element) return
      const watch = new ResizeObserver(() => {
        size.current = { width: element.offsetWidth, height: element.offsetHeight }
        invalidate()
      })
      watch.observe(element)
      return () => watch.disconnect()
    },
    [invalidate],
  )
  const calculate = useCallback(
    (object: Object3D, camera: Camera, { width, height }: { width: number; height: number }) => {
      place.setFromMatrixPosition(object.matrixWorld)
      // Html hides what is behind the eye.
      if (!toScreen(place, camera, { width, height, left: 0, top: 0 }, place)) return [0, 0]
      const own = size.current
      const at = { x: place.x + (beside ? BESIDE.x + own.width / 2 : 0), y: place.y + (beside ? BESIDE.y + own.height / 2 : 0) }
      const blocks = layout.message ? [...inTheWay(), layout.message] : inTheWay()
      const free = freePlace({ at, size: own, blocks, view: { left: GAP, top: GAP, right: width - GAP, bottom: height - GAP }, gap: GAP })
      return free ? [(free.left + free.right) / 2, (free.top + free.bottom) / 2] : [at.x, at.y]
    },
    [beside],
  )
  return (
    // zIndexRange keeps it under the panels.
    <Html ref={settle} position={[x, y, z]} center zIndexRange={[0, 0]} style={labelStyle} calculatePosition={calculate}>
      {children}
    </Html>
  )
}
