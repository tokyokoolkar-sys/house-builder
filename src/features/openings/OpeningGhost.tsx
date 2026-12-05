// The translucent preview of an opening: under the cursor while placing, or where a dragged opening would land.
// The door leaf and handle are drawn solid, so R shows which face and hand the door takes.
import { COLOR_INVALID, COLOR_POP, INVALID_OPACITY, OPENING_SIZES } from '../../core/constants'
import { useHouse } from '../../core/store'
import { useUI } from '../../core/ui'
import { openingPlacement } from '../walls'
import { useOpeningGhost } from './ghostStore'
import { openingParts } from './openingModel'
import { ghostDepth, isValidPlacement } from './placement'

const VALID_OPACITY = 0.4
const LEAF_OPACITY = 0.75
// Drawn only, never picked: the ghost must not steal the wall's pointer events.
const noRaycast = () => null

export function OpeningGhost() {
  const ghost = useOpeningGhost((s) => s.ghost)
  const doc = useHouse((s) => s.doc)
  const placingKind = useUI((s) => s.openingKind)
  const placingFlip = useUI((s) => s.openingFlip)
  if (!ghost) return null

  const wall = doc.walls[ghost.wallId]
  const moving = ghost.movingId ? doc.openings[ghost.movingId] : undefined
  if (!wall || (ghost.movingId && !moving)) return null
  // A press that has not moved yet is a click: no ghost, the opening stays put.
  if (moving && moving.offset === ghost.offset) return null

  const kind = moving?.kind ?? placingKind
  const flip = moving?.flip ?? placingFlip
  const valid = isValidPlacement(doc, wall.id, kind, ghost.offset, ghost.movingId ?? undefined)
  const { width, height, sill } = OPENING_SIZES[kind]
  const tint = valid ? COLOR_POP : COLOR_INVALID
  const leaves = openingParts(kind, flip).filter((part) => part.material === 'wood' || part.material === 'brass')

  const { center, rotationY } = openingPlacement(wall, ghost.offset, width)
  return (
    <group position={[center.x, 0, center.z]} rotation-y={rotationY}>
      <group position={[0, sill + height / 2, 0]}>
        <mesh raycast={noRaycast}>
          <boxGeometry args={[width, height, ghostDepth(wall, ghost.offset, width)]} />
          <meshBasicMaterial
            color={tint}
            transparent
            opacity={valid ? VALID_OPACITY : INVALID_OPACITY}
            depthWrite={false}
          />
        </mesh>
        {leaves.map((part, i) => (
          <mesh key={i} position={part.position} raycast={noRaycast}>
            <boxGeometry args={part.size} />
            <meshBasicMaterial color={tint} transparent opacity={LEAF_OPACITY} depthWrite={false} />
          </mesh>
        ))}
      </group>
    </group>
  )
}
