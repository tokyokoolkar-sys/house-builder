// The translucent preview of an opening: under the cursor while placing, or where a dragged opening would land.
import { useHouse } from '../../core/store'
import { COLOR_INVALID, COLOR_POP, INVALID_OPACITY, OPENING_SIZES } from '../../core/constants'
import { useUI } from '../../core/ui'
import { isValidPlacement, rotationOf } from './placement'
import { FRAME_DEPTH } from './openingModel'
import { useOpeningGhost } from './ghostStore'

const VALID_OPACITY = 0.4
// Drawn only, never picked: the ghost must not steal the wall's pointer events.
const noRaycast = () => null

export function OpeningGhost() {
  const ghost = useOpeningGhost((s) => s.ghost)
  const doc = useHouse((s) => s.doc)
  const placingKind = useUI((s) => s.openingKind)
  if (!ghost) return null

  const wall = doc.walls[ghost.wallId]
  const moving = ghost.movingId ? doc.openings[ghost.movingId] : undefined
  if (!wall || (ghost.movingId && !moving)) return null

  const kind = moving?.kind ?? placingKind
  const valid = isValidPlacement(doc, wall.id, kind, ghost.offset, ghost.movingId ?? undefined)
  const { width, height, sill } = OPENING_SIZES[kind]

  return (
    <group position={[wall.a.x, 0, wall.a.z]} rotation-y={rotationOf(wall)}>
      <mesh position={[ghost.offset, sill + height / 2, 0]} raycast={noRaycast}>
        <boxGeometry args={[width, height, FRAME_DEPTH]} />
        <meshBasicMaterial
          color={valid ? COLOR_POP : COLOR_INVALID}
          transparent
          opacity={valid ? VALID_OPACITY : INVALID_OPACITY}
          depthWrite={false}
        />
      </mesh>
    </group>
  )
}
