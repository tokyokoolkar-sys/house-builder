// The translucent preview of an opening: under the cursor while placing, where a dragged
// opening would land, or the size a resize handle is dragging it to. The parts that give
// the spec its look (a door's leaf and handle, a window's frame and bars) are drawn
// stronger, so R shows which face and hand a door takes.
import { useEffect, useMemo } from 'react'
import { BoxGeometry, Mesh, MeshBasicMaterial, type BufferGeometry } from 'three'
import { COLOR_INVALID, COLOR_POP, INVALID_OPACITY, OPENING_PRESETS } from '../../core/constants'
import { DEFAULT_FINISH } from '../../core/finishes'
import { bottomOf, levelBase } from '../../core/levels'
import { useHouse } from '../../core/store'
import type { GlassUnit, Opening, Wall } from '../../core/types'
import { useUI } from '../../core/ui'
import { shadersFor, whenAhead } from '../../scene/gi/shapesAhead'
import { SceneLabel } from '../../scene/SceneLabel'
import { bendsWithWall, openingPlacement } from '../walls'
import { LABEL_LIFT } from '../walls/label'
import { useOpeningGhost } from './ghostStore'
import { surfaceMaterial } from '../finishes/materials'
import { bentParts, type BentPart } from './bentOpening'
import { bentGeometry, partGeometry, partPosition } from './bentGeometry'
import type { CornerCut } from './corner'
import { ghostCorners, ghostLook, type GhostOf } from './ghostParts'
import type { OpeningPart, PartMaterial, Slides } from './openingModel'
import { centreHeight, specProblem } from './placement'
import { placedOf, resizedOpening } from './edit'
import { useResizePreview } from './resizeStore'
import { useHeldGlass } from './heldGlass'
import { useLastUnit } from './lastUnit'
import { openingToPlace, unitToPlace } from './placeOpening'
import { movedTo } from './drag'
import { openingLine, type Line } from './runLine'
import { slidesIn } from './openingLook'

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
  /** v57: it is shown in its own hole, by a held handle */
  cut?: boolean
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
  // v34: read so the ghost follows the unit a new opening would take (unitToPlace reads them); v57: and the glass and how it opens
  // (openingToPlace).
  useHeldGlass((s) => s.glass)
  useHeldGlass((s) => s.glazing)
  useHeldGlass((s) => s.unit)
  useHeldGlass((s) => s.unitFor)
  useLastUnit((s) => s.unit)

  if (resize) {
    const opening = doc.openings[resize.id]
    if (!opening) return NONE
    return [resizedOpening(doc, opening, resize.placed), ...(resize.also ?? [])].map((one) => ({ opening: one, ignoreId: one.id, unit: one.unit, cut: true }))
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

/** A first opening's finish: the tint stands in for its colour, and only its grain shows. */
function partMaterial(material: PartMaterial, style: Opening['style'], tint: string) {
  // The handles are brass and the rails and bars steel, which take no finish: they show as the tint alone. v34: a unit's spacers show as the frame.
  if (material === 'brass' || material === 'steel') return tintOnly(tint)
  const finish = material === 'leaf' ? DEFAULT_FINISH.leaf() : DEFAULT_FINISH.frame(style)
  return surfaceMaterial('trim', finish, { tint, opacity: PART_OPACITY })
}

/** v56: a mesh of every sort a ghost is drawn with, for their shaders to be made before the first one shows (shapesAhead). */
function everySort(): Mesh[] {
  const box = new BoxGeometry()
  const specs = Object.values(OPENING_PRESETS)
  const parts = specs.flatMap((spec) => (['frame', 'leaf', 'brass'] as const).map((material) => partMaterial(material, spec.style, COLOR_POP)))
  return parts.map((material) => new Mesh(box, material))
}

const HERE = [0, 0, 0] as const

/**
 * One part of the ghost: a flat one stands where it is laid out, a bent one's points are where they are in the world. Said as a place too:
 * left out, the mesh would stay where the flat one stood.
 */
function GhostPart({ part, material }: { part: OpeningPart | BentPart; material: MeshBasicMaterial | ReturnType<typeof surfaceMaterial> }) {
  const geometry = useMemo((): BufferGeometry => ('positions' in part ? bentGeometry(part) : partGeometry(part)), [part])
  useEffect(() => () => geometry.dispose(), [geometry])
  return <mesh position={'positions' in part ? HERE : partPosition(part)} geometry={geometry} material={material} raycast={noRaycast} />
}

/** v57: one as a picture of the bar holds it, for its shaders to be made before all the others' (OpeningsAhead). */
export function HeldOpening({ opening, wall, slides }: { opening: Opening; wall: Wall; slides: Slides }) {
  const { flip, depth } = opening
  const of: GhostOf = { spec: placedOf(opening).spec, flip, depth, wall: { thickness: wall.thickness, offset: wall.offset }, cut: false, slides }
  return <GhostMeshes as={JSON.stringify(of)} line={null} offset={0} valid />
}

export function OpeningGhost() {
  const shown = useShown()
  // The first one of a visit was held up by its shaders, 0.3 s on the computer it was measured on.
  useEffect(() => whenAhead(() => void shadersFor(...everySort()).catch((error: unknown) => console.warn('Making the shaders of a ghost ahead failed', error))), [])
  const doc = useHouse((s) => s.doc)
  const corners = ghostCorners(doc, shown.map(({ opening }) => opening))
  // By its place in the list, so that the one that is held keeps its meshes from step to step.
  return shown.map((one, i) => <Ghost key={i} {...one} corners={corners.get(one.opening.id)} />)
}

/** Its meshes. `as` is what it looks like, as text: while the ghost runs along a wall that stays what it is, and so do they. */
function GhostMeshes({ as, line, offset, valid }: { as: string; line: Line | null; offset: number; valid: boolean }) {
  const { look, style } = useMemo(() => {
    const of = JSON.parse(as) as GhostOf
    return { look: ghostLook(of), style: of.spec.style }
  }, [as])
  const flat = useMemo(() => [look.hole, ...look.parts], [look])
  const [hole, ...parts] = useMemo(() => (line ? bentParts(line, flat, offset) : flat), [line, flat, offset])
  const tint = valid ? COLOR_POP : COLOR_INVALID
  return (
    <>
      <GhostPart part={hole} material={tintOnly(tint, valid ? VALID_OPACITY : INVALID_OPACITY)} />
      {parts.map((part, i) => (
        <GhostPart key={i} part={part} material={partMaterial(part.material, style, tint)} />
      ))}
    </>
  )
}

function Ghost({ opening, ignoreId, unit, cut = false, corners }: Shown & { corners?: readonly CornerCut[] }) {
  const doc = useHouse((s) => s.doc)
  const wall = doc.walls[opening.wallId]
  if (!wall) return null
  const { offset, flip, depth, width } = opening
  const { spec } = placedOf(opening)
  // Glass on a curve follows it: the ghost is bent along the arc, in world coordinates. v44 (SPEC v44 D2): along the
  // walls under it, as the opening will be drawn. Its glass is no unit there (SPEC v34 rule 1).
  const drawn = openingLine(doc, opening)
  const line = bendsWithWall(opening) && drawn && !drawn.straight ? drawn.line : null
  // v57: a sliding door's panels or a glass door's leaves, as the opening would be placed (SPEC v57 rules 46 and 55); in the text, so that the meshes follow it.
  const of: GhostOf = { spec, flip, depth, wall: { thickness: wall.thickness, offset: wall.offset }, unit: line ? undefined : unit, corners, cut, slides: slidesIn(doc, wall, opening) }
  // v13: the sill counts from the wall's bottom, which may stand on a platform.
  const base = levelBase(doc, wall.levelId) + bottomOf(wall)
  const { center, rotationY } = openingPlacement(wall, offset, width)
  const problem = specProblem(doc, wall.id, opening, offset, ignoreId)
  return (
    <>
      <group name="opening-ghost" position={line ? [0, base, 0] : [center.x, base, center.z]} rotation-y={line ? 0 : rotationY}>
        <group position={[0, centreHeight(spec), 0]}>
          <GhostMeshes as={JSON.stringify(of)} line={line} offset={line ? offset : 0} valid={problem === null} />
        </group>
      </group>
      {/* v57: red says that it cannot stand there, and this why, as a wall that waits does. */}
      {problem ? <SceneLabel at={[center.x, base + spec.sill + spec.height + LABEL_LIFT, center.z]}>{problem}</SceneLabel> : null}
    </>
  )
}
