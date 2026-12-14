// The translucent preview of an opening: under the cursor while placing, where a dragged
// opening would land, or the size a resize handle is dragging it to. The parts that give
// the spec its look (a door's leaf and handle, a window's frame and bars) are drawn
// stronger, so R shows which face and hand a door takes.
import { useEffect, useMemo } from 'react'
import { MeshBasicMaterial } from 'three'
import { COLOR_INVALID, COLOR_POP, INVALID_OPACITY } from '../../core/constants'
import { DEFAULT_FINISH } from '../../core/finishes'
import { bottomOf, levelBase } from '../../core/levels'
import { useHouse } from '../../core/store'
import type { GlassUnit, OpeningDepth, OpeningSpec } from '../../core/types'
import { useUI } from '../../core/ui'
import { arcOf, bendsWithWall, openingPlacement } from '../walls'
import { useOpeningGhost } from './ghostStore'
import { surfaceMaterial } from '../finishes/materials'
import { bentOpeningParts, bentVolume, type BentPart } from './bentOpening'
import { bentGeometry, partGeometry, partPosition } from './bentGeometry'
import { openingParts, openingSite, type OpeningPart } from './openingModel'
import { centreHeight, ghostDepth, specProblem } from './placement'
import { fitToWall } from './spec'
import { useResizePreview } from './resizeStore'
import { useHeldGlass } from './heldGlass'
import { useLastUnit } from './lastUnit'
import { unitToPlace } from './placeOpening'

const VALID_OPACITY = 0.4
const PART_OPACITY = 0.75
// Drawn only, never picked: the ghost must not steal the wall's pointer events.
const noRaycast = () => null

interface Shown {
  wallId: string
  spec: OpeningSpec
  offset: number
  flip: boolean
  /** where the frame stands across the wall, for an opening already on it (SPEC v12 rule 12) */
  depth?: OpeningDepth
  /** the opening being changed, which must not block its own spot */
  ignoreId?: string
  /** v34: the glass unit the opening has, or will get when placed (SPEC v34 rule 9) */
  unit?: GlassUnit
}

/** What the ghost stands for right now, or null when there is none to draw. */
function useShown(): Shown | null {
  const doc = useHouse((s) => s.doc)
  const ghost = useOpeningGhost((s) => s.ghost)
  const resize = useResizePreview((s) => s.preview)
  const placingSpec = useUI((s) => s.openingSpec)
  const placingPreset = useUI((s) => s.openingPreset)
  const placingFlip = useUI((s) => s.openingFlip)
  const placingDepth = useUI((s) => s.openingDepth)
  // v34: read so the ghost follows the unit a new opening would take (unitToPlace reads them).
  useHeldGlass((s) => s.unit)
  useHeldGlass((s) => s.unitFor)
  useLastUnit((s) => s.unit)

  if (resize) {
    const opening = doc.openings[resize.id]
    if (!opening) return null
    return { wallId: opening.wallId, ...resize.placed, flip: opening.flip, depth: opening.depth, ignoreId: opening.id, unit: opening.unit }
  }
  if (!ghost) return null
  const { wallId, offset, movingId } = ghost
  if (!movingId) {
    // A glass wall rises to the wall's top, as it will be placed.
    const wall = doc.walls[wallId]
    const spec = wall ? fitToWall(doc, wall, placingPreset, placingSpec) : placingSpec
    return { wallId, offset, spec, flip: placingFlip, depth: placingDepth, unit: unitToPlace(spec.fill) }
  }
  const moving = doc.openings[movingId]
  // A press that has not moved yet is a click: no ghost, the opening stays put.
  if (!moving || moving.offset === offset) return null
  return { wallId, offset, spec: moving, flip: moving.flip, depth: moving.depth, ignoreId: movingId, unit: moving.unit }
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
  const geometry = useMemo(() => partGeometry(part), [part])
  useEffect(() => () => geometry.dispose(), [geometry])
  // The handles are brass, which takes no finish: they show as the tint alone. v34: a unit's spacers show as the frame.
  const finish = part.material === 'frame' || part.material === 'spacer' ? DEFAULT_FINISH.frame(spec.style) : DEFAULT_FINISH.leaf()
  const material = part.material === 'brass' ? tintOnly(tint) : surfaceMaterial('trim', finish, { tint, opacity: PART_OPACITY })
  return <mesh position={partPosition(part)} geometry={geometry} material={material} raycast={noRaycast} />
}

/** One part of the ghost of a bent opening: only its frame, in the tint, the way a flat window's is. */
function BentGhostPart({ part, spec, tint }: { part: BentPart; spec: OpeningSpec; tint: string }) {
  const geometry = useMemo(() => bentGeometry(part), [part])
  useEffect(() => () => geometry.dispose(), [geometry])
  const material = surfaceMaterial('trim', DEFAULT_FINISH.frame(spec.style), { tint, opacity: PART_OPACITY })
  return <mesh geometry={geometry} material={material} raycast={noRaycast} />
}

function BentVolume({ part, tint, opacity }: { part: BentPart; tint: string; opacity: number }) {
  const geometry = useMemo(() => bentGeometry(part), [part])
  useEffect(() => () => geometry.dispose(), [geometry])
  return (
    <mesh geometry={geometry} raycast={noRaycast}>
      <meshBasicMaterial color={tint} transparent opacity={opacity} depthWrite={false} />
    </mesh>
  )
}

export function OpeningGhost() {
  const shown = useShown()
  const doc = useHouse((s) => s.doc)
  const wall = shown ? doc.walls[shown.wallId] : undefined
  if (!shown || !wall) return null

  const { spec, offset, flip, depth, ignoreId, unit } = shown
  const valid = specProblem(doc, wall.id, spec, offset, ignoreId) === null
  const tint = valid ? COLOR_POP : COLOR_INVALID
  const site = openingSite(wall, { depth })
  // The parts that give the spec its look; the rest is the translucent volume.
  const looks = (part: { material: OpeningPart['material'] }) =>
    spec.fill === 'glass' ? part.material !== 'glass' : part.material === 'leaf' || part.material === 'brass'
  // v34: drawn with the unit the opening has or will get, so its bars and spacers are as placed (SPEC v34 rules 5, 6, 9).
  const parts = openingParts(spec, flip, site, undefined, unit).filter(looks)

  // Glass on a curve follows it: the ghost is bent along the arc, in world coordinates.
  const bent = bendsWithWall(spec) && arcOf(wall) !== null
  // v13: the sill counts from the wall's bottom, which may stand on a platform.
  const base = levelBase(doc, wall.levelId) + bottomOf(wall)
  if (bent) {
    // The translucent volume is the whole opening swept along the arc; the frame and bars show over it.
    const volume = bentVolume(wall, spec, offset, site)
    // v16: a door on a curve shows its leaf and handle, as on a straight wall.
    const frames = bentOpeningParts(wall, spec, offset, site, flip).filter(spec.fill === 'glass' ? (part) => part.material === 'frame' : looks)
    return (
      <group name="opening-ghost" position={[0, base + centreHeight(spec), 0]}>
        <BentVolume part={volume} tint={tint} opacity={valid ? VALID_OPACITY : INVALID_OPACITY} />
        {frames.map((part, i) => (
          <BentGhostPart key={i} part={part} spec={spec} tint={tint} />
        ))}
      </group>
    )
  }

  const { center, rotationY } = openingPlacement(wall, offset, spec.width)
  return (
    <group name="opening-ghost" position={[center.x, base, center.z]} rotation-y={rotationY}>
      <group position={[0, centreHeight(spec), 0]}>
        <mesh position={[0, 0, site.frameZ]} raycast={noRaycast}>
          <boxGeometry args={[spec.width, spec.height, ghostDepth(wall, offset, spec.width, false, { depth })]} />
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
