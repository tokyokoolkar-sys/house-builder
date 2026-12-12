// The saved roofs. A click selects one in the select tool; otherwise they stay out of the way.
import { Matrix4, Mesh } from 'three'
import type { ThreeEvent } from '@react-three/fiber'
import { memo, useEffect, useMemo } from 'react'
import { hasLevelAbove, useLevelPlace } from '../../core/levels'
import { useHouse } from '../../core/store'
import { useView } from '../../core/view'
import type { RoofShape } from '../../core/types'
import { useUI } from '../../core/ui'
import { closingError } from './draft'
import { uprightFaceUVs } from '../finishes/uv'
import { edgeSupports } from './edgeSupports'
import { useCutPieces, type CutPiece } from '../shapes/cut/targets'
import { drawnStyle, GABLE_ENDS, roofCutPieces, roofGeometry, type RaisedRun } from './roofGeometry'
import { raisedRuns } from './raised'
import { roofMaterialsFor } from './roofMaterials'
import { useRoofDraft } from './roofDraft'
import { withoutGroup } from '../shapes/cut/solids'
import { pickData } from '../../core/pick'
import { useIsHidden } from '../../core/visibility'

/** A left press that travelled further than this was a drag, not a click. */
const CLICK_SLOP_PX = 4
const noRaycast = () => null

/**
 * `top` is the roof's level top; `underLevel`, another level stands on it (a flat roof then hangs);
 * `inert` roofs (on a level below the active one) show but take no pointer events.
 */
function RoofMesh({ roof, top, underLevel, inert }: { roof: RoofShape; top: number; underLevel: boolean; inert: boolean }) {
  // While a handle or arrow changes it, the roof shows the change.
  const edited = useRoofDraft((s) => (s.edit?.from.id === roof.id ? s.edit.roof : null))
  const selecting = useUI((s) => s.tool === 'select')

  const shown = edited ?? roof
  const invalid = edited !== null && closingError(edited.nodes, edited.style, edited.bulges) !== null
  const materials = roofMaterialsFor(shown, invalid ? 'invalid' : 'solid')
  // What holds up each edge, as a key: walls and columns come and go without the roof changing.
  const supports = useHouse((s) => JSON.stringify(edgeSupports(s.doc, shown)))
  // v15: the "up to roof" walls that take the place of the roof's ends (SPEC v15 rule 19), as a key too.
  const raised = useHouse((s) => JSON.stringify(raisedRuns(s.doc, shown)))
  // The gable's end walls come without texture coordinates: lay their pattern in metres. So do a shed's and a butterfly's.
  const geometry = useMemo(() => {
    const built = roofGeometry(shown, top, underLevel, JSON.parse(supports) as number[], JSON.parse(raised) as RaisedRun[])
    const style = drawnStyle(shown)
    return style === 'gable' || style === 'shed' || style === 'butterfly' ? uprightFaceUVs(built, GABLE_ENDS) : built
  }, [shown, top, underLevel, supports, raised])
  useEffect(() => () => geometry.dispose(), [geometry])
  const shownGeometry = useCutRoof(shown, top, underLevel, supports, raised, geometry)

  const select = (event: ThreeEvent<MouseEvent>) => {
    if (event.delta > CLICK_SLOP_PX) return
    event.stopPropagation()
    useUI.getState().setSelection({ kind: 'roof', id: roof.id })
  }

  return (
    <mesh
      geometry={shownGeometry}
      material={drawnStyle(shown) === 'flat' ? materials.slab : [materials.slope, materials.ends]}
      castShadow
      receiveShadow
      // Only the select tool takes clicks here; under the roof tool they fall through to the ground.
      raycast={inert ? noRaycast : Mesh.prototype.raycast}
      userData={pickData({ selection: { kind: 'roof', id: roof.id }, parts: ['slopes', 'ends'] })}
      onClick={selecting && !inert ? select : undefined}
    />
  )
}

/** the roofs stand in the house as they are built: their geometry is in world space */
const IN_PLACE = new Matrix4()

/**
 * The roof with what cut shapes passing through it take out (SPEC v14 rule 17), each of its closed solids cut on
 * its own; the opened faces take the finish its eave's edge shows. `geometry` itself while nothing cuts it.
 */
function useCutRoof(roof: RoofShape, top: number, underLevel: boolean, supports: string, raised: string, geometry: ReturnType<typeof roofGeometry>) {
  // The raised walls join the key only when there are some, so a roof without them keeps the key it always had.
  const key = `roof:${JSON.stringify(raised === '[]' ? [roof, top, underLevel, supports] : [roof, top, underLevel, supports, raised])}`
  const pieces = useMemo(
    () =>
      roofCutPieces(roof, geometry, top, JSON.parse(raised) as RaisedRun[]).map(({ solid, faceGroup, hiddenGroup }, i): CutPiece => ({
        key: `${key}#${i}`,
        solid,
        faceGroup,
        hiddenGroup,
        // An end is drawn as its two faces alone.
        uncut: hiddenGroup === undefined ? undefined : withoutGroup(solid, hiddenGroup),
      })),
    [roof, geometry, top, raised, key],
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
  return useCutPieces(geometry, pieces, IN_PLACE)
}

// Compared by value: every commit clones the whole doc, so identities always change.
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
