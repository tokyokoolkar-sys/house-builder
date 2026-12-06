// The translucent preview of an opening: under the cursor while placing, where a dragged
// opening would land, or the size a resize handle is dragging it to. The parts that give
// the spec its look (a door's leaf and handle, a window's frame and bars) are drawn
// stronger, so R shows which face and hand a door takes.
import { useEffect, useMemo } from 'react'
import { BoxGeometry, MeshBasicMaterial } from 'three'
import { COLOR_INVALID, COLOR_POP, INVALID_OPACITY } from '../../core/constants'
import { DEFAULT_FINISH } from '../../core/finishes'
import { levelBase } from '../../core/levels'
import { useHouse } from '../../core/store'
import type { OpeningSpec } from '../../core/types'
import { useUI } from '../../core/ui'
import { openingPlacement } from '../walls'
import { useOpeningGhost } from './ghostStore'
import { surfaceMaterial } from '../finishes/materials'
import { metricUVs } from '../finishes/uv'
import { openingParts, type OpeningPart } from './openingModel'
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

const tints = new Map<string, MeshBasicMaterial>()
const tintOnly = (tint: string) => {
  let material = tints.get(tint)
  if (!material) {
    material = new MeshBasicMaterial({ color: tint, transparent: true, opacity: PART_OPACITY, depthWrite: false })
    tints.set(tint, material)
  }
  return material
}

/** One part of the ghost: in the finish a new opening would get, under the ghost's tint. */
function GhostPart({ part, spec, tint }: { part: OpeningPart; spec: OpeningSpec; tint: string }) {
  const [x, y, z] = part.size
  const geometry = useMemo(() => metricUVs(new BoxGeometry(x, y, z)), [x, y, z])
  useEffect(() => () => geometry.dispose(), [geometry])
  // The handles are brass, which takes no finish: they show as the tint alone.
  const finish = part.material === 'frame' ? DEFAULT_FINISH.frame(spec.style) : DEFAULT_FINISH.leaf()
  const material = part.material === 'brass' ? tintOnly(tint) : surfaceMaterial('trim', finish, { tint, opacity: PART_OPACITY })
  return <mesh position={part.position} geometry={geometry} material={material} raycast={noRaycast} />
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
    spec.fill === 'glass' ? part.material !== 'glass' : part.material === 'leaf' || part.material === 'brass',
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
          <GhostPart key={i} part={part} spec={spec} tint={tint} />
        ))}
      </group>
    </group>
  )
}
