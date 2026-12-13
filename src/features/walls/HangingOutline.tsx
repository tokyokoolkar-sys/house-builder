// v24 (SPEC H6): in Plan, a wall that hangs over the active level (its bottom HANG_HEIGHT or more over that floor) draws no
// body and no section: only a dashed outline of its footprint, over everything and never picked (as the snap marker's
// guide is drawn), and a footprint that the Select tool alone can pick. Under every other tool it takes no rays, so
// drawing reaches the ground under it.
import { Line } from '../../scene/lines/Line'
import { useEffect, useMemo } from 'react'
import { BufferGeometry, DoubleSide, Float32BufferAttribute, Mesh } from 'three'
import { FLOOR_Y } from '../../core/constants'
import type { Wall } from '../../core/types'
import { footprintFaces, footprintRing } from './footprintRing'

/** over the floor, so the slab or the ground never hides the outline, as the plan's dimension lines sit */
const LIFT = FLOOR_Y + 0.05
const noRaycast = () => null
/** the plan's line colour, as the dimension chains are drawn */
const LINE_COLOR = '#3a3632'

/** The flat footprint, one quad per sampled piece, at y = 0. */
function footprintGeometry(wall: Wall): BufferGeometry {
  const { left, right } = footprintFaces(wall)
  const positions: number[] = []
  for (let i = 0; i < left.length - 1; i++) {
    const [l0, l1, r0, r1] = [left[i], left[i + 1], right[i], right[i + 1]]
    positions.push(l0.x, 0, l0.z, r0.x, 0, r0.z, l1.x, 0, l1.z, l1.x, 0, l1.z, r0.x, 0, r0.z, r1.x, 0, r1.z)
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  return geometry
}

/**
 * Drawn at the level's floor (the caller's group stands there, and hears the click). `selecting`: the Select tool is on,
 * so the footprint takes rays.
 */
export function HangingOutline({ wall, selecting }: { wall: Wall; selecting: boolean }) {
  const points = useMemo(() => {
    const ring = footprintRing(wall)
    return [...ring, ring[0]].map((p) => [p.x, LIFT, p.z] as [number, number, number])
  }, [wall])
  const geometry = useMemo(() => footprintGeometry(wall), [wall])
  // Freed when the wall changes or Plan lets go of it: R3F never disposes a geometry passed in as a prop.
  useEffect(() => () => geometry.dispose(), [geometry])
  return (
    <>
      <Line points={points} color={LINE_COLOR} lineWidth={1.5} dashed dashSize={0.15} gapSize={0.1} depthTest={false} renderOrder={10} raycast={noRaycast} />
      <mesh
        name="hanging-footprint"
        geometry={geometry}
        position-y={LIFT}
        raycast={selecting ? Mesh.prototype.raycast : noRaycast}
      >
        <meshBasicMaterial transparent opacity={0} depthTest={false} depthWrite={false} side={DoubleSide} />
      </mesh>
    </>
  )
}
