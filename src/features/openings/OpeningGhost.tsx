// The translucent preview of an opening: under the cursor while placing, where a dragged
// opening would land, or the size a resize handle is dragging it to. The parts that give
// the spec its look (a door's leaf and handle, a window's frame and bars) are drawn
// stronger, so R shows which face and hand a door takes.
import { useEffect, useMemo } from 'react'
import { BoxGeometry, Mesh, MeshBasicMaterial } from 'three'
import { COLOR_INVALID, COLOR_POP, INVALID_OPACITY, OPENING_PRESETS } from '../../core/constants'
import { DEFAULT_FINISH } from '../../core/finishes'
import { bottomOf, levelBase } from '../../core/levels'
import { useHouse } from '../../core/store'
import type { GlassUnit, Opening, OpeningSpec } from '../../core/types'
import { useUI } from '../../core/ui'
import { shadersFor, whenAhead } from '../../scene/gi/shapesAhead'
import { bendsWithWall, openingPlacement } from '../walls'
import { useOpeningGhost } from './ghostStore'
import { surfaceMaterial } from '../finishes/materials'
import { bentOpeningParts, bentVolume, type BentPart } from './bentOpening'
import { bentGeometry, partGeometry, partPosition } from './bentGeometry'
import { openingParts, openingSite, type OpeningPart } from './openingModel'
import { centreHeight, ghostDepth, specProblem } from './placement'
import { resizedOpening } from './edit'
import { useResizePreview } from './resizeStore'
import { useHeldGlass } from './heldGlass'
import { useLastUnit } from './lastUnit'
import { openingToPlace, unitToPlace } from './placeOpening'
import { movedTo } from './drag'
import { openingLine } from './runLine'

const VALID_OPACITY = 0.4
const PART_OPACITY = 0.75
// Drawn only, never picked: the ghost must not steal the wall's pointer events.
const noRaycast = () => null

interface Shown {
  /**
   * v44: the opening as it would be placed, moved or sized: on the wall under its centre, its spec, flip and depth
   * side (SPEC v12 rule 12) as the commit would write them
   */
  opening: Opening
  /** the opening being changed, which must not block its own spot */
  ignoreId?: string
  /** v34: the glass unit the opening has, or will get when placed (SPEC v34 rule 9) */
  unit?: GlassUnit
}

const NONE: readonly Shown[] = []

/** What the ghosts stand for right now. */
function useShown(): readonly Shown[] {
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
    if (!opening) return NONE
    return [resizedOpening(doc, opening, resize.placed), ...(resize.also ?? [])].map((one) => ({ opening: one, ignoreId: one.id, unit: one.unit }))
  }
  if (!ghost) return NONE
  const { wallId, offset, movingId } = ghost
  if (!movingId) {
    // A glass wall rises to the wall's top, as it will be placed.
    const choice = { openingSpec: placingSpec, openingPreset: placingPreset, openingFlip: placingFlip, openingDepth: placingDepth }
    const opening = openingToPlace(doc, wallId, offset, choice)
    return opening ? [{ opening, unit: unitToPlace(opening.fill) }] : NONE
  }
  const moving = doc.openings[movingId]
  // A press that has not moved yet is a click: no ghost, the opening stays put.
  if (!moving || moving.offset === offset) return NONE
  const moved = movedTo(doc, movingId, offset)
  return moved ? [{ opening: moved, ignoreId: movingId, unit: moving.unit }] : NONE
}

const tints = new Map<string, MeshBasicMaterial>()
/** Kept, the volume's too (v56): with a material of its own for each showing its shader was made anew each time the ghost came back. */
const tintOnly = (tint: string, opacity = PART_OPACITY) => {
  const key = `${tint}:${opacity}`
  let material = tints.get(key)
  if (!material) {
    material = new MeshBasicMaterial({ color: tint, transparent: true, opacity, depthWrite: false })
    tints.set(key, material)
  }
  return material
}

/** In the finish a new opening would get, under the ghost's tint. */
function partMaterial(part: Pick<OpeningPart, 'material'>, spec: OpeningSpec, tint: string) {
  // The handles are brass, which takes no finish: they show as the tint alone. v34: a unit's spacers show as the frame.
  const finish = part.material === 'frame' || part.material === 'spacer' ? DEFAULT_FINISH.frame(spec.style) : DEFAULT_FINISH.leaf()
  return part.material === 'brass' ? tintOnly(tint) : surfaceMaterial('trim', finish, { tint, opacity: PART_OPACITY })
}

/** v56: a mesh of every sort a ghost is drawn with, for their shaders to be made before the first one shows (shapesAhead). */
function everySort(): Mesh[] {
  const box = new BoxGeometry()
  const specs = Object.values(OPENING_PRESETS)
  const parts = specs.flatMap((spec) => (['frame', 'leaf', 'brass'] as const).map((material) => partMaterial({ material }, spec, COLOR_POP)))
  return parts.map((material) => new Mesh(box, material))
}

/** One part of the ghost. */
function GhostPart({ part, spec, tint }: { part: OpeningPart; spec: OpeningSpec; tint: string }) {
  const geometry = useMemo(() => partGeometry(part), [part])
  useEffect(() => () => geometry.dispose(), [geometry])
  return <mesh position={partPosition(part)} geometry={geometry} material={partMaterial(part, spec, tint)} raycast={noRaycast} />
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
  return <mesh geometry={geometry} material={tintOnly(tint, opacity)} raycast={noRaycast} />
}

export function OpeningGhost() {
  const shown = useShown()
  // The first one of a visit was held up by its shaders, 0.3 s on the computer it was measured on.
  useEffect(() => whenAhead(() => void shadersFor(...everySort()).catch((error: unknown) => console.warn('Making the shaders of a ghost ahead failed', error))), [])
  // By its place in the list, so that the one that is held keeps its meshes from step to step.
  return shown.map((one, i) => <Ghost key={i} {...one} />)
}

function Ghost({ opening, ignoreId, unit }: Shown) {
  const doc = useHouse((s) => s.doc)
  const wall = doc.walls[opening.wallId]
  if (!wall) return null

  const { offset, flip, depth } = opening
  const spec: OpeningSpec = opening
  const valid = specProblem(doc, wall.id, opening, offset, ignoreId) === null
  const tint = valid ? COLOR_POP : COLOR_INVALID
  const site = openingSite(wall, { depth })
  // The parts that give the spec its look; the rest is the translucent volume.
  const looks = (part: { material: OpeningPart['material'] }) =>
    spec.fill === 'glass' ? part.material !== 'glass' : part.material === 'leaf' || part.material === 'brass'
  // v34: drawn with the unit the opening has or will get, so its bars and spacers are as placed (SPEC v34 rules 5, 6, 9).
  const parts = openingParts(spec, flip, site, undefined, unit).filter(looks)

  // Glass on a curve follows it: the ghost is bent along the arc, in world coordinates. v44 (SPEC v44 D2): along the
  // walls under it, as the opening will be drawn.
  const drawn = openingLine(doc, opening)
  const bent = bendsWithWall(spec) && drawn !== null && !drawn.straight
  // v13: the sill counts from the wall's bottom, which may stand on a platform.
  const base = levelBase(doc, wall.levelId) + bottomOf(wall)
  if (bent) {
    // The translucent volume is the whole opening swept along the arc; the frame and bars show over it.
    const volume = bentVolume(drawn.line, spec, offset, site)
    // v16: a door on a curve shows its leaf and handle, as on a straight wall.
    const frames = bentOpeningParts(drawn.line, spec, offset, site, flip).filter(spec.fill === 'glass' ? (part) => part.material === 'frame' : looks)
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
        <mesh position={[0, 0, site.frameZ]} material={tintOnly(tint, valid ? VALID_OPACITY : INVALID_OPACITY)} raycast={noRaycast}>
          <boxGeometry args={[spec.width, spec.height, ghostDepth(wall, offset, spec.width, false, { depth })]} />
        </mesh>
        {parts.map((part, i) => (
          <GhostPart key={i} part={part} spec={spec} tint={tint} />
        ))}
      </group>
    </group>
  )
}
