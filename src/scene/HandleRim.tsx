// The soft dark rim behind a round handle (SPEC v9 Q3). A child of the handle's own mesh, so it
// scales and moves with it; drawn just before it and never picked.
import { HANDLE_RIM_COLOR, HANDLE_RIM_OPACITY, HANDLE_RIM_SCALE } from './handleLook'

const noRaycast = () => null

/**
 * A slightly larger sphere behind a sphere, or a ring around a flat dot. `renderOrder` is the
 * handle's own: the rim draws one step before it.
 */
export function HandleRim({ shape, radius, renderOrder }: { shape: 'sphere' | 'circle'; radius: number; renderOrder: number }) {
  return (
    <mesh scale={shape === 'sphere' ? HANDLE_RIM_SCALE : 1} renderOrder={renderOrder - 1} raycast={noRaycast}>
      {shape === 'sphere' ? (
        <sphereGeometry args={[radius, 16, 12]} />
      ) : (
        <ringGeometry args={[radius * 0.95, radius * HANDLE_RIM_SCALE, 24]} />
      )}
      <meshBasicMaterial color={HANDLE_RIM_COLOR} transparent opacity={HANDLE_RIM_OPACITY} depthTest={false} depthWrite={false} />
    </mesh>
  )
}
