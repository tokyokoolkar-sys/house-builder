// The selected stair's rotate handle: a ring arrow above its head. A click turns the stair a quarter about its foot.
// It is drawn over everything and picked first, so neither the stair nor the floor above hides it.
import { useFrame, type ThreeEvent } from '@react-three/fiber'
import { useRef, useState } from 'react'
import { Group, Mesh, Vector3, type Intersection, type Raycaster } from 'three'
import { useLevelPlace } from '../../core/levels'
import { stairDirection, stairLength } from '../../core/stairs'
import type { Stair } from '../../core/types'
import { handleColor } from '../../scene/handleLook'
import { CLICK_SLOP_PX, useStairDrag } from './stairDrag'
import { rotateStair } from './stairEdit'

const RING_RADIUS = 0.16
const RING_TUBE = 0.03
const RING_ARC = Math.PI * 1.5
const HIT_RADIUS = RING_RADIUS + 0.06
/** above the head, clear of the top tread */
const LIFT = 0.15
/** from far away the handle grows, to stay this many pixels across */
const HANDLE_MIN_PX = 28

const seen = new Vector3()
const noRaycast = () => null

/** The handle is drawn over everything, so it is also picked before everything. */
function raycastFirst(this: Mesh, raycaster: Raycaster, intersects: Intersection[]): void {
  const own: Intersection[] = []
  Mesh.prototype.raycast.call(this, raycaster, own)
  for (const found of own) intersects.push({ ...found, distance: 0 })
}

function Overlay({ lit }: { lit: boolean }) {
  return <meshBasicMaterial color={handleColor(lit)} depthTest={false} depthWrite={false} />
}

export function StairHandle({ stair }: { stair: Stair }) {
  // While the stair is dragged, the handle goes with it.
  const drawn = useStairDrag((s) => (s.drag?.stair.id === stair.id ? s.drag.stair : stair))
  const { base, climb: height, relation } = useLevelPlace(stair.levelId)
  const group = useRef<Group>(null)
  const [hovered, setHovered] = useState(false)
  useFrame(({ camera, size }) => {
    const handle = group.current
    if (!handle) return
    // How far in front of the camera, and what a metre there covers on screen.
    const depth = -seen.copy(handle.position).applyMatrix4(camera.matrixWorldInverse).z
    const pixelsPerMetre = (camera.projectionMatrix.elements[5] * size.height) / 2 / depth
    handle.scale.setScalar(Math.max(1, HANDLE_MIN_PX / 2 / HIT_RADIUS / pixelsPerMetre))
  })
  if (relation === 'above') return null

  const along = stairDirection(drawn.dir)
  const length = stairLength(height)
  const turn = (event: ThreeEvent<MouseEvent>) => {
    // Otherwise the ground behind hears the click and drops the selection.
    event.stopPropagation()
    if (event.delta <= CLICK_SLOP_PX) rotateStair(stair.id)
  }

  return (
    <group ref={group} position={[drawn.at.x + along.x * length, base + height + LIFT, drawn.at.z + along.z * length]}>
      <mesh
        raycast={raycastFirst}
        onClick={turn}
        onPointerDown={(event) => event.stopPropagation()}
        onPointerOver={(event) => {
          event.stopPropagation()
          setHovered(true)
        }}
        onPointerOut={() => setHovered(false)}
      >
        <sphereGeometry args={[HIT_RADIUS, 16, 12]} />
        <meshBasicMaterial visible={false} />
      </mesh>
      {/* Laid flat so that the arc runs from +x to +z, the way a click turns the stair. */}
      <group rotation-x={Math.PI / 2}>
        <mesh renderOrder={10} raycast={noRaycast}>
          <torusGeometry args={[RING_RADIUS, RING_TUBE, 10, 32, RING_ARC]} />
          <Overlay lit={hovered} />
        </mesh>
        <mesh position={[0, -RING_RADIUS, 0]} rotation-z={-Math.PI / 2} renderOrder={10} raycast={noRaycast}>
          <coneGeometry args={[RING_TUBE * 2.5, RING_TUBE * 4, 16]} />
          <Overlay lit={hovered} />
        </mesh>
      </group>
    </group>
  )
}
