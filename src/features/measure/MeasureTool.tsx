// The measure tool (SPEC v14 rule 12): click a point, click a second, and a line runs between them with its length.
// Mounted only while the tool is active; nothing is selected, changed or saved.
import { Html, Line } from '@react-three/drei'
import { useThree } from '@react-three/fiber'
import { useEffect, useState } from 'react'
import * as THREE from 'three'
import { COLOR_POP } from '../../core/constants'
import { useActiveLevel } from '../../core/levels'
import { useToolKey } from '../../core/toolKeys'
import type { Vec2 } from '../../core/types'
import { useGroundPointer } from '../../scene/groundPointer'
import { clearSnapMark, useSnapRadius } from '../snapping'
import { landOn } from '../walls/landing'
import { LABEL_LIFT, labelStyle } from '../walls/label'
import { measureLabel } from './measure'
import { useMeasureStore, type MeasurePoint } from './measureStore'

/** A press that travelled further than this was a drag, not a click. */
const CLICK_SLOP_PX = 4
const DOT_RADIUS = 0.07
/** The catcher is the only thing at the ground; anything above it is the house. */
const GROUND_EPS = 1e-6
const noRaycast = () => null

/** The nearest point of the house under the ray, or null: the ground catcher lies under everything. */
function houseHit(scene: THREE.Object3D, ray: THREE.Ray): THREE.Vector3 | null {
  const caster = new THREE.Raycaster()
  caster.ray.copy(ray)
  const hit = caster.intersectObjects(scene.children, true).find((h) => h.point.y > GROUND_EPS)
  return hit ? hit.point : null
}

const toTuple = (p: MeasurePoint): [number, number, number] => [p.x, p.y, p.z]

function Dot({ at }: { at: MeasurePoint }) {
  return (
    <mesh position={toTuple(at)} renderOrder={3} raycast={noRaycast}>
      <sphereGeometry args={[DOT_RADIUS, 12, 8]} />
      <meshBasicMaterial color={COLOR_POP} depthTest={false} />
    </mesh>
  )
}

export function MeasureTool() {
  const scene = useThree((s) => s.scene)
  const { base } = useActiveLevel()
  const radiusAt = useSnapRadius()
  const a = useMeasureStore((s) => s.a)
  const b = useMeasureStore((s) => s.b)
  // Where the pointer would put the second point, while only the first is set.
  const [hover, setHover] = useState<MeasurePoint | null>(null)

  // The point a click or a hover lands on: the house under the pointer if there is one, else the active level's
  // plane. Its plan position then snaps as a wall's press does (Ctrl turns that off), and it keeps its height.
  const resolve = (plane: Vec2, ray: THREE.Ray, ctrlKey: boolean): MeasurePoint => {
    const hit = houseHit(scene, ray)
    const y = hit ? hit.y : base
    const spot = hit ? { x: hit.x, z: hit.z } : plane
    const { at } = landOn(spot, radiusAt(spot.x, y, spot.z), y, ctrlKey)
    return { x: at.x, y, z: at.z }
  }

  useGroundPointer(base, {
    onMove: (point, event) => {
      const { a: first, b: second } = useMeasureStore.getState()
      if (!first || second) return
      setHover(resolve(point, event.ray, event.nativeEvent.ctrlKey))
    },
    onClick: (point, event) => {
      if (event.delta > CLICK_SLOP_PX) return
      useMeasureStore.getState().click(resolve(point, event.ray, event.nativeEvent.ctrlKey))
    },
  })

  // Esc clears the points, and only when there are some; with none, the key goes on.
  useToolKey('Escape', () => {
    const { a: first, b: second, clear } = useMeasureStore.getState()
    if (!first && !second) return false
    clear()
    return true
  })
  // Leaving the tool drops its points and its snap marker.
  useEffect(
    () => () => {
      useMeasureStore.getState().clear()
      clearSnapMark()
    },
    [],
  )

  const to = b ?? (a ? hover : null)
  return (
    <group>
      {a ? <Dot at={a} /> : null}
      {b ? <Dot at={b} /> : null}
      {a && to ? (
        <>
          <Line points={[toTuple(a), toTuple(to)]} color={COLOR_POP} lineWidth={2} depthTest={false} renderOrder={2} raycast={noRaycast} />
          <Html
            position={[(a.x + to.x) / 2, (a.y + to.y) / 2 + LABEL_LIFT, (a.z + to.z) / 2]}
            center
            zIndexRange={[0, 0]}
            style={labelStyle}
          >
            {measureLabel(a, to)}
          </Html>
        </>
      ) : null}
    </group>
  )
}
