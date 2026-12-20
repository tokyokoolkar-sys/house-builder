// v46 (SPEC v46 rule 11): the ring a Smooth point's handle wears, in the handle's colour, over a soft dark rim so it
// reads on any ground. A child of the handle's own mesh, so it scales and moves with it; never picked.
import { DoubleSide } from 'three'
import { HANDLE_RIM_COLOR, HANDLE_RIM_OPACITY } from './handleLook'

const noRaycast = () => null
/** the ring's inner and outer edge, and its rim's, as a share of the handle's radius */
const INNER = 1.45
const OUTER = 1.75
const RIM = 0.12

/**
 * Drawn in the mesh's own XY plane: a flat dot's (already lying down); `horizontal` lays it down round a sphere, so it
 * reads from above and from the side. `renderOrder` is the handle's own.
 */
export function SmoothRing({ radius, color, renderOrder, horizontal = false }: { radius: number; color: string; renderOrder: number; horizontal?: boolean }) {
  return (
    <group rotation-x={horizontal ? -Math.PI / 2 : 0}>
      <mesh renderOrder={renderOrder - 1} raycast={noRaycast}>
        <ringGeometry args={[radius * (INNER - RIM), radius * (OUTER + RIM), 32]} />
        <meshBasicMaterial color={HANDLE_RIM_COLOR} transparent opacity={HANDLE_RIM_OPACITY} depthTest={false} depthWrite={false} side={DoubleSide} />
      </mesh>
      <mesh renderOrder={renderOrder} raycast={noRaycast}>
        <ringGeometry args={[radius * INNER, radius * OUTER, 32]} />
        <meshBasicMaterial color={color} transparent depthTest={false} depthWrite={false} side={DoubleSide} />
      </mesh>
    </group>
  )
}
