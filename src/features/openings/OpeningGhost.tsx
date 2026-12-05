// The translucent preview of an opening: under the cursor while placing, where a dragged
// opening would land, or the size a resize handle is dragging it to. The parts that give
// the spec its look (a door's leaf and handle, a window's frame and bars) are drawn
// stronger, so R shows which face and hand a door takes.
import { COLOR_INVALID, COLOR_POP, INVALID_OPACITY } from '../../core/constants'
import { levelBase } from '../../core/levels'
import { useHouse } from '../../core/store'
import type { OpeningSpec } from '../../core/types'
import { useUI } from '../../core/ui'
import { openingPlacement } from '../walls'
import { useOpeningGhost } from './ghostStore'
import { openingParts } from './openingModel'
import { centreHeight, ghostDepth, specProblem } from './placement'
import { useResizePreview } from './resizeStore'

const VALID_OPACITY = 0.4
const PART_OPACITY = 0.75
// Drawn only, never picked: the ghost must not steal the wall's pointer events.
const noRaycast = () => null

interface Shown {
  wallId: string
  spec: OpeningSpec
  offset: number
  flip: boolean
  /** the opening being changed, which must not block its own spot */
  ignoreId?: string
}

/** What the ghost stands for right now, or null when there is none to draw. */
function useShown(): Shown | null {
  const doc = useHouse((s) => s.doc)
  const ghost = useOpeningGhost((s) => s.ghost)
  const resize = useResizePreview((s) => s.preview)
  const placingSpec = useUI((s) => s.openingSpec)
  const placingFlip = useUI((s) => s.openingFlip)

  if (resize) {
    const opening = doc.openings[resize.id]
    if (!opening) return null
    return { wallId: opening.wallId, ...resize.placed, flip: opening.flip, ignoreId: opening.id }
  }
  if (!ghost) return null
  const { wallId, offset, movingId } = ghost
  if (!movingId) return { wallId, offset, spec: placingSpec, flip: placingFlip }
  const moving = doc.openings[movingId]
  // A press that has not moved yet is a click: no ghost, the opening stays put.
  if (!moving || moving.offset === offset) return null
  return { wallId, offset, spec: moving, flip: moving.flip, ignoreId: movingId }
}

export function OpeningGhost() {
  const shown = useShown()
  const doc = useHouse((s) => s.doc)
  const wall = shown ? doc.walls[shown.wallId] : undefined
  if (!shown || !wall) return null

  const { spec, offset, flip, ignoreId } = shown
  const valid = specProblem(doc, wall.id, spec, offset, ignoreId) === null
  const tint = valid ? COLOR_POP : COLOR_INVALID
  const parts = openingParts(spec, flip).filter((part) =>
    spec.fill === 'glass' ? part.material !== 'glass' : part.material === 'wood' || part.material === 'brass',
  )

  const { center, rotationY } = openingPlacement(wall, offset, spec.width)
  return (
    <group name="opening-ghost" position={[center.x, levelBase(doc, wall.levelId), center.z]} rotation-y={rotationY}>
      <group position={[0, centreHeight(spec), 0]}>
        <mesh raycast={noRaycast}>
          <boxGeometry args={[spec.width, spec.height, ghostDepth(wall, offset, spec.width)]} />
          <meshBasicMaterial
            color={tint}
            transparent
            opacity={valid ? VALID_OPACITY : INVALID_OPACITY}
            depthWrite={false}
          />
        </mesh>
        {parts.map((part, i) => (
          <mesh key={i} position={part.position} raycast={noRaycast}>
            <boxGeometry args={part.size} />
            <meshBasicMaterial color={tint} transparent opacity={PART_OPACITY} depthWrite={false} />
          </mesh>
        ))}
      </group>
    </group>
  )
}
