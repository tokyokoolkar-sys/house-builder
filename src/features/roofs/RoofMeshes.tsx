// The saved roofs. A click selects one in the select tool; otherwise they stay out of the way.
import { Mesh } from 'three'
import type { ThreeEvent } from '@react-three/fiber'
import { Edges } from '@react-three/drei'
import { memo, useEffect, useMemo } from 'react'
import { COLOR_POP } from '../../core/constants'
import { hasLevelAbove, useLevelPlace } from '../../core/levels'
import { useHouse } from '../../core/store'
import type { RoofShape } from '../../core/types'
import { useUI } from '../../core/ui'
import { closingError } from './draft'
import { uprightFaceUVs } from '../finishes/uv'
import { edgeSupports } from './edgeSupports'
import { drawnStyle, GABLE_ENDS, roofGeometry } from './roofGeometry'
import { roofMaterialsFor } from './roofMaterials'
import { useRoofDraft } from './roofDraft'
import { pickData } from '../../core/pick'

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
  const selected = useUI((s) => s.selection?.kind === 'roof' && s.selection.id === roof.id)
  const selecting = useUI((s) => s.tool === 'select')

  const shown = edited ?? roof
  const invalid = edited !== null && closingError(edited.nodes, edited.style, edited.bulges) !== null
  const materials = roofMaterialsFor(shown, invalid ? 'invalid' : 'solid')
  // What holds up each edge, as a key: walls and columns come and go without the roof changing.
  const supports = useHouse((s) => JSON.stringify(edgeSupports(s.doc, shown)))
  // The gable's end walls come without texture coordinates: lay their pattern in metres.
  const geometry = useMemo(() => {
    const built = roofGeometry(shown, top, underLevel, JSON.parse(supports) as number[])
    return drawnStyle(shown) === 'gable' ? uprightFaceUVs(built, GABLE_ENDS) : built
  }, [shown, top, underLevel, supports])
  useEffect(() => () => geometry.dispose(), [geometry])

  const select = (event: ThreeEvent<MouseEvent>) => {
    if (event.delta > CLICK_SLOP_PX) return
    event.stopPropagation()
    useUI.getState().setSelection({ kind: 'roof', id: roof.id })
  }

  return (
    <mesh
      geometry={geometry}
      material={drawnStyle(shown) === 'flat' ? materials.slab : [materials.slope, materials.ends]}
      castShadow
      receiveShadow
      // Only the select tool takes clicks here; under the roof tool they fall through to the ground.
      raycast={inert ? noRaycast : Mesh.prototype.raycast}
      userData={pickData({ selection: { kind: 'roof', id: roof.id } })}
      onClick={selecting && !inert ? select : undefined}
    >
      {selected && !inert ? <Edges color={COLOR_POP} lineWidth={2} raycast={noRaycast} /> : null}
    </mesh>
  )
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

/** A roof on a level above the active one is not drawn at all. */
function LevelRoof({ roof }: { roof: RoofShape }) {
  const place = useLevelPlace(roof.levelId)
  const underLevel = useHouse((s) => hasLevelAbove(s.doc, roof.levelId))
  // Below the active level a roof answers only the select tool.
  const selecting = useUI((s) => s.tool === 'select')
  if (place.relation === 'above') return null
  return (
    <MemoRoofMesh roof={roof} top={place.base + place.height} underLevel={underLevel} inert={place.relation === 'below' && !selecting} />
  )
}

export function RoofMeshes() {
  const roofs = useHouse((s) => s.doc.roofs)
  return Object.values(roofs).map((roof) => <LevelRoof key={roof.id} roof={roof} />)
}
