// The saved roofs. A click selects one in the select tool; otherwise they stay out of the way.
import { BufferGeometry, Float32BufferAttribute, Matrix4, Mesh, type Material } from 'three'
import type { ThreeEvent } from '@react-three/fiber'
import { memo, useEffect, useMemo } from 'react'
import { hasLevelAbove, levelIndex, levelRelation, useLevelPlace } from '../../core/levels'
import { useHouse } from '../../core/store'
import { useView } from '../../core/view'
import type { RoofShape, Vec2 } from '../../core/types'
import type { EdgeFace } from './edgeSupports'
import { dormerFootprints } from './dormers'
import { placeDormerAt, useDormerPlacing } from './dormerEdit'
import { letGoDormer } from './heldDormer'
import { RoofDormers } from './RoofDormers'
import { WaitingDormer } from './WaitingDormer'
import { useUI } from '../../core/ui'
import { closingError } from './draft'
import { drawnRoof } from './smoothPoints'
import { roofCover } from '../floors/roundness'
import { useLevelRuns, type UprightRuns } from '../finishes/levelRuns'
import { uprightFaceUVs } from '../finishes/uv'
import { flatCornersOf, flatSupportsOf, roofFacesOf } from './roofEdges'
import { MAX_PIECES, useCutPieces, type CutPiece } from '../shapes/cut/targets'
import { useCuttersTouching } from '../shapes/cut/useCut'
import { roofCuts } from './roofCuts'
import { drawnStyle, GABLE_ENDS, roofCutPieces, roofGeometry, SLAB_TRIM, type RaisedRun } from './roofGeometry'
import { warnOnce } from '../../core/warnOnce'
import { raisedRuns } from './raised'
import { roofMaterialsFor } from './roofMaterials'
import { draftOf, useRoofDraft } from './roofDraft'
import { joinGeometries, withoutGroup } from '../shapes/cut/solids'
import { pickData } from '../../core/pick'
import { useIsHidden } from '../../core/visibility'
import { clickSlop } from '../../core/pointer'

const noRaycast = () => null

/**
 * `top` is the roof's level top; `underLevel`, another level stands on it (a flat roof then hangs);
 * `inert` roofs (on a level below the active one) show but take no pointer events.
 */
export function RoofMesh({ roof, top, underLevel, inert }: { roof: RoofShape; top: number; underLevel: boolean; inert: boolean }) {
  // While a handle or arrow changes it, the roof shows the change.
  const edited = useRoofDraft((s) => draftOf(s.edit, roof.id))
  const selecting = useUI((s) => s.tool === 'select')

  // v46 (SPEC v46 rule 6): drawn with its curves through Smooth points worked out, before its supports and corners are.
  const shown = drawnRoof(edited ?? roof)
  const invalid = edited !== null && closingError(edited.nodes, edited.style, edited.bulges, edited.smooth) !== null
  const materials = roofMaterialsFor(shown, invalid ? 'invalid' : 'solid')
  // What holds up each edge, as a key: walls and columns come and go without the roof changing. A flat roof reads the
  // flat rule; a pitched one (R2) the faces of the walls it is built on, and never the flat rule (SPEC R2 rule P2).
  const supports = useHouse((s) => JSON.stringify(flatSupportsOf(s.doc, shown) ?? null))
  const faces = useHouse((s) => JSON.stringify(roofFacesOf(s.doc, shown) ?? null))
  // R3 corners: a flat roof's walls' joined corners at its sharp walled corners, as a key too ('null' when it has none).
  const corners = useHouse((s) => JSON.stringify(flatCornersOf(s.doc, shown) ?? null))
  // v15: the "up to roof" walls that take the place of the roof's ends (SPEC v15 rule 19), as a key too.
  const raised = useHouse((s) => JSON.stringify(raisedRuns(s.doc, shown)))
  // v42 (SPEC v42 rule F5): where the level above or a later flat roof is drawn instead, as a key too ('[]' for none).
  // The level above cuts only while it is drawn: with it above the active level, nothing stands on the roof.
  const activeId = useUI((s) => s.activeLevelId)
  const cuts = useHouse((s) => {
    const above = s.doc.levels[levelIndex(s.doc, shown.levelId) + 1]
    return JSON.stringify(roofCuts(s.doc, shown, !!above && levelRelation(s.doc, above.id, activeId) !== 'above'))
  })
  // v46 (SPEC v46 rule 19): what a rounded flat roof's corners keep covered, as a key too ('[]' when it rounds none).
  const cover = useHouse((s) => JSON.stringify(roofCover(s.doc, shown)))
  // v17: where the roof's dormers stand, taken out of its slopes (SPEC v17 rule 12), as a key too.
  const holes = useMemo(() => JSON.stringify(dormerFootprints(shown, parsedFaces(faces))), [shown, faces])
  const made = useMemo(() => {
    try {
      return roofGeometry(shown, top, underLevel, parsedSupports(supports), JSON.parse(raised) as RaisedRun[], JSON.parse(holes) as Vec2[][], parsedFaces(faces), parsedCorners(corners), JSON.parse(cuts) as Vec2[][], JSON.parse(cover) as Vec2[][])
    } catch (error) {
      return fallbackGeometry(shown, top, error, parsedFaces(faces))
    }
  }, [shown, top, underLevel, supports, faces, raised, holes, corners, cuts, cover])
  useEffect(() => () => made.dispose(), [made])
  // The gable's end walls come without texture coordinates: lay their pattern in metres. So do a shed's and a butterfly's.
  // v43 (SPEC v43 J2): and a flat roof's edge, each by the one rule, u along its level's runs where it lies in one.
  const runs = useLevelRuns(shown.levelId)
  const geometry = useMemo(() => {
    const style = drawnStyle(shown)
    const upright = style === 'flat' ? SLAB_TRIM : style === 'gable' || style === 'shed' || style === 'butterfly' ? GABLE_ENDS : null
    return upright === null || !made.getAttribute('uv') ? made : uprightFaceUVs(made.clone(), upright, { runs: runs.runs })
  }, [made, shown, runs])
  useEffect(() => () => void (geometry !== made && geometry.dispose()), [geometry, made])
  // What the solid is built from joins the cut's key only when it is there, so a roof without it keeps its key.
  const built = `${corners === 'null' ? supports : `${supports}+${corners}`}${cuts === '[]' ? '' : `+${cuts}`}`
  const pieces = useRoofCutPieces(shown, top, underLevel, built, faces, raised, holes, geometry, runs)

  // v57: while a new dormer waits for a click on this roof it goes along with the pointer, on the side of the roof that is seen.
  const armed = useDormerPlacing((s) => s.roofId === roof.id)
  const follow = {
    onPointerMove: (event: ThreeEvent<PointerEvent>) => {
      event.stopPropagation()
      useDormerPlacing.setState({ at: { x: event.point.x, z: event.point.z } })
    },
    onPointerOut: () => useDormerPlacing.setState({ at: null }),
  }

  const select = (event: ThreeEvent<MouseEvent>) => {
    if (event.delta > clickSlop()) return
    event.stopPropagation()
    // v17: with "Add dormer" armed on this roof, the click places one there instead (SPEC v17 rule 12).
    if (useDormerPlacing.getState().roofId === roof.id) return void placeDormerAt(roof.id, { x: event.point.x, z: event.point.z })
    useUI.getState().setSelection({ kind: 'roof', id: roof.id })
    // v57: a click on the roof beside its held dormer is for the roof, which is selected already.
    letGoDormer()
  }

  const look: MeshLook = {
    material: drawnStyle(shown) === 'flat' ? materials.slab : [materials.slope, materials.ends],
    castShadow: true,
    receiveShadow: true,
    // Only the select tool takes clicks here; under the roof tool they fall through to the ground.
    raycast: inert ? noRaycast : Mesh.prototype.raycast,
    userData: pickData({ selection: { kind: 'roof', id: roof.id }, parts: ['slopes', 'ends'] }),
    onClick: selecting && !inert ? select : undefined,
  }
  // v17: a mansard has more solids than one cut target takes (MAX_PIECES), and so may a hip; they are cut a few at a time.
  const body = pieces.length <= MAX_PIECES ? <CutWhole geometry={geometry} pieces={pieces} look={look} /> : <CutInChunks geometry={geometry} pieces={pieces} look={look} />
  return (
    <>
      <group {...(armed ? follow : {})}>
        {body}
        {shown.dormers?.length ? <RoofDormers roof={roof} shown={shown} top={top} faces={faces} inert={inert} onClick={look.onClick} /> : null}
      </group>
      {armed ? <WaitingDormer roof={roof} top={top} faces={faces} /> : null}
    </>
  )
}

/** The keys back as values: a flat roof's supports, a pitched roof's wall faces; none for the other kind. */
const parsedSupports = (key: string) => (JSON.parse(key) as number[] | null) ?? undefined
const parsedFaces = (key: string) => (JSON.parse(key) as EdgeFace[] | null) ?? undefined
const parsedCorners = (key: string) => (JSON.parse(key) as (Vec2[] | null)[] | null) ?? undefined

/** What every mesh of a roof is drawn with, whichever way it is cut. */
interface MeshLook {
  material: Material | Material[]
  castShadow: boolean
  receiveShadow: boolean
  raycast: Mesh['raycast']
  userData: Record<string, unknown>
  onClick?: (event: ThreeEvent<MouseEvent>) => void
}

/** A roof of at most MAX_PIECES solids: one mesh, its solids cut together as useCutPieces does. */
function CutWhole({ geometry, pieces, look }: { geometry: BufferGeometry; pieces: readonly CutPiece[]; look: MeshLook }) {
  return <mesh geometry={useCutPieces(geometry, pieces, IN_PLACE)} {...look} />
}

/**
 * v17: a roof of more solids: drawn whole, as one mesh, while no cut reaches it; else in meshes of up to MAX_PIECES
 * solids each, every solid cut on its own, so none is left out.
 */
function CutInChunks({ geometry, pieces, look }: { geometry: BufferGeometry; pieces: readonly CutPiece[]; look: MeshLook }) {
  const box = useMemo(() => {
    geometry.computeBoundingBox()
    return geometry.boundingBox!.clone()
  }, [geometry])
  const touching = useCuttersTouching(box)
  const chunks = useMemo(() => Array.from({ length: Math.ceil(pieces.length / MAX_PIECES) }, (_, i) => pieces.slice(i * MAX_PIECES, (i + 1) * MAX_PIECES)), [pieces])
  if (!touching.length) return <mesh geometry={geometry} {...look} />
  return chunks.map((chunk, i) => <CutChunk key={i} pieces={chunk} look={look} />)
}

function CutChunk({ pieces, look }: { pieces: readonly CutPiece[]; look: MeshLook }) {
  const whole = useMemo(() => joinGeometries(pieces.map((piece) => piece.uncut ?? piece.solid)), [pieces])
  useEffect(() => () => whole.dispose(), [whole])
  return <mesh geometry={useCutPieces(whole, pieces, IN_PLACE)} {...look} />
}

/**
 * The last guard (v17): a roof whose geometry throws is drawn as its plain hip, or as nothing when that throws too, and
 * the console says so; never an uncaught error that blanks the app.
 */
function fallbackGeometry(roof: RoofShape, top: number, error: unknown, faces?: readonly EdgeFace[]): BufferGeometry {
  warnOnce(`Roof ${roof.id} could not be built; it is drawn as a plain hip, or not at all`, error)
  try {
    const plain = { ...roof, style: 'hip' as const }
    delete plain.dormers
    try {
      return roofGeometry(plain, top, false, undefined, undefined, [], faces)
    } catch {
      // R2 (SPEC P8): on the drawn outline, as before R2, when the wall faces cannot carry it either.
      return roofGeometry(plain, top)
    }
  } catch {
    return new BufferGeometry().setAttribute('position', new Float32BufferAttribute(new Float32Array(0), 3))
  }
}

/** The roof's cut solids, or none (it is drawn uncut) when they cannot be made. */
function cutPiecesOrNone(...args: Parameters<typeof roofCutPieces>): ReturnType<typeof roofCutPieces> {
  try {
    return roofCutPieces(...args)
  } catch (error) {
    warnOnce(`Roof ${args[0].id} could not be made into solids for a cut; it is drawn uncut`, error)
    return []
  }
}

/** the roofs stand in the house as they are built: their geometry is in world space */
const IN_PLACE = new Matrix4()

/**
 * The roof's closed solids as cut shapes passing through it cut them (SPEC v14 rule 17), each on its own; the opened
 * faces take the finish its eave's edge shows. A flat roof and a cone are one solid, `geometry` itself.
 */
function useRoofCutPieces(
  roof: RoofShape,
  top: number,
  underLevel: boolean,
  supports: string,
  faces: string,
  raised: string,
  holes: string,
  geometry: ReturnType<typeof roofGeometry>,
  /** v43 (SPEC v43 J2): the runs its faces are laid by */
  laid: UprightRuns,
): CutPiece[] {
  // The raised walls join the key only when there are some, so a roof without them keeps the key it always had. What
  // holds its edges is a flat roof's supports, or a pitched roof's wall faces.
  const edges = supports === 'null' ? faces : supports
  const key = `roof:${JSON.stringify(raised === '[]' ? [roof, top, underLevel, edges] : [roof, top, underLevel, edges, raised])}${laid.key ? `:${laid.key}` : ''}`
  const pieces = useMemo(
    () =>
      cutPiecesOrNone(roof, geometry, top, JSON.parse(raised) as RaisedRun[], JSON.parse(holes) as Vec2[][], parsedFaces(faces), { runs: laid.runs }).map(({ solid, faceGroup, hiddenGroup }, i): CutPiece => ({
        key: `${key}#${i}`,
        solid,
        faceGroup,
        hiddenGroup,
        // An end is drawn as its two faces alone.
        uncut: hiddenGroup === undefined ? undefined : withoutGroup(solid, hiddenGroup),
      })),
    [roof, geometry, top, raised, holes, faces, key, laid],
  )
  useEffect(
    () => () => {
      for (const piece of pieces) {
        if (piece.solid !== geometry) piece.solid.dispose()
        piece.uncut?.dispose()
      }
    },
    [pieces, geometry],
  )
  return pieces
}

// Compared by value: a commit can make every object of the house anew (core/store.ts), so another one says nothing.
const MemoRoofMesh = memo(
  RoofMesh,
  (before, after) =>
    JSON.stringify(before.roof) === JSON.stringify(after.roof) &&
    before.top === after.top &&
    before.underLevel === after.underLevel &&
    before.inert === after.inert,
)

/** A roof on a level above the active one is not drawn at all, nor any roof in Plan (SPEC v14 rule 7). */
function LevelRoof({ roof }: { roof: RoofShape }) {
  const place = useLevelPlace(roof.levelId)
  const underLevel = useHouse((s) => hasLevelAbove(s.doc, roof.levelId))
  // Below the active level a roof answers only the select tool, the brush, and the measure tool's rays (SPEC v14 rule 12).
  const picking = useUI((s) => s.tool === 'select' || s.tool === 'paint' || s.tool === 'measure')
  const hidden = useIsHidden('roof', roof)
  const plan = useUI((s) => s.cameraMode === 'plan')
  if (place.relation === 'above' || hidden || plan) return null
  return (
    <MemoRoofMesh roof={roof} top={place.base + place.height} underLevel={underLevel} inert={place.relation === 'below' && !picking} />
  )
}

export function RoofMeshes() {
  const roofs = useView((v) => v.roofs)
  return Object.values(roofs).map((roof) => <LevelRoof key={roof.id} roof={roof} />)
}
