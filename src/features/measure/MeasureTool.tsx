// The measure tool (SPEC v14 rule 12): click a point, click a second, and a line runs between them with its length.
// Mounted only while the tool is active; nothing is selected, changed or saved.
import { Html } from '@react-three/drei'
import { Line } from '../../scene/lines/Line'
import { useThree } from '@react-three/fiber'
import { useEffect, useRef, useState } from 'react'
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
import { clickSlop, tapAllowed } from '../../core/pointer'

const DOT_RADIUS = 0.07
const noRaycast = () => null
/** Only plain meshes are house surfaces; lines and points are drawn, never picked. */
const SURFACE_TYPES = new Set(['Mesh', 'InstancedMesh'])

/** Shown means every object above it is visible, so an invisible mesh is nothing. */
function isShown(object: THREE.Object3D): boolean {
  for (let o: THREE.Object3D | null = object; o; o = o.parent) if (!o.visible) return false
  return true
}

/** Whether the object is `root` or inside it: the measure tool's own parts, which it never measures against. */
function isWithin(object: THREE.Object3D, root: THREE.Object3D | null): boolean {
  if (!root) return false
  for (let o: THREE.Object3D | null = object; o; o = o.parent) if (o === root) return true
  return false
}

/**
 * The nearest house surface under the ray, or null. Candidates are the shown meshes of the scene, except the ground
 * catcher the click came through and the measure tool's own parts. A mesh whose own raycast picks nothing (a helper, or
 * a house part that its tool is not picking) adds no hit, as the scene's pickers expect. Sunken surfaces below the
 * ground count: only the catcher is ground.
 */
function houseHit(scene: THREE.Object3D, camera: THREE.Camera, ray: THREE.Ray, ground: THREE.Object3D, own: THREE.Object3D | null): THREE.Vector3 | null {
  const candidates: THREE.Object3D[] = []
  scene.traverse((o) => {
    if (SURFACE_TYPES.has(o.type) && o !== ground && isShown(o) && !isWithin(o, own)) candidates.push(o)
  })
  const caster = new THREE.Raycaster()
  caster.ray.copy(ray)
  caster.camera = camera
  const hit = caster.intersectObjects(candidates, false)[0]
  return hit ? hit.point : null
}

/** What a pointer event brings: the ray, the object it was delivered to (the catcher), and the native event. */
interface PointerLike {
  ray: THREE.Ray
  object: THREE.Object3D
  nativeEvent: { ctrlKey: boolean }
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
  const camera = useThree((s) => s.camera)
  // The tool's own parts, which the house test leaves out.
  const own = useRef<THREE.Group>(null)
  const { base } = useActiveLevel()
  const radiusAt = useSnapRadius()
  const a = useMeasureStore((s) => s.a)
  const b = useMeasureStore((s) => s.b)
  // Where the pointer would put the second point, while only the first is set.
  const [hover, setHover] = useState<MeasurePoint | null>(null)

  // The point a click or a hover lands on: the house under the pointer if there is one, else the active level's
  // plane. Its plan position then snaps as a wall's press does (Ctrl turns that off), and it keeps its height.
  const resolve = (plane: Vec2, event: PointerLike): MeasurePoint => {
    const { ray, object: ground, nativeEvent } = event
    const hit = houseHit(scene, camera, ray, ground, own.current)
    const y = hit ? hit.y : base
    const spot = hit ? { x: hit.x, z: hit.z } : plane
    const { at } = landOn(spot, radiusAt(spot.x, y, spot.z), y, nativeEvent.ctrlKey)
    return { x: at.x, y, z: at.z }
  }

  useGroundPointer(base, {
    onMove: (point, event) => {
      const { a: first, b: second } = useMeasureStore.getState()
      if (!first || second) return
      setHover(resolve(point, event))
    },
    onClick: (point, event) => {
      // v20 rule 2: a touch a second finger joined was the camera's.
      if (event.delta > clickSlop() || !tapAllowed(event)) return
      useMeasureStore.getState().click(resolve(point, event))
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
    <group ref={own}>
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
