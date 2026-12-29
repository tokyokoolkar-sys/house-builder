// v57 (SPEC v57 rule 8): a roof that is not there yet, as itself: in its own style, slopes and finishes, seen through a little, or red.
import { useEffect, useMemo } from 'react'
import { DoubleSide, MeshBasicMaterial, type BufferGeometry } from 'three'
import { COLOR_INVALID, INVALID_OPACITY } from '../../core/constants'
import type { HouseDoc, RoofShape, Vec2 } from '../../core/types'
import { Line } from '../../scene/lines/Line'
import { uprightFaceUVs } from '../finishes/uv'
import { dormerFootprints } from './dormers'
import { flatCornersOf, flatSupportsOf, roofFacesOf } from './roofEdges'
import { RoofDormers } from './RoofDormers'
import { drawnStyle, GABLE_ENDS, outlineFillGeometry, roofGeometry, roofLine, SLAB_TRIM } from './roofGeometry'
import { roofMaterialsFor } from './roofMaterials'
import { drawnRoof } from './smoothPoints'

const noRaycast = () => null

/** One that cannot be built is its outline, as the saved one is something plainer (RoofMeshes): never an error that blanks the page. */
function builtOr(plain: BufferGeometry, build: () => BufferGeometry): BufferGeometry {
  try {
    const built = build()
    plain.dispose()
    return built
  } catch {
    plain.addGroup(0, Infinity, 0)
    return plain
  }
}

interface HeldRoofProps {
  roof: RoofShape
  /** the height it lies on: its storey's top */
  top: number
  /** the house whose walls it stands on */
  house: HouseDoc
  invalid?: boolean
}

export function HeldRoof({ roof, top, house, invalid = false }: HeldRoofProps) {
  const shown = useMemo(() => drawnRoof(roof), [roof])
  // As text: another change of the house builds nothing here.
  const under = useMemo(() => JSON.stringify([flatSupportsOf(house, shown), flatCornersOf(house, shown)]), [house, shown])
  const faces = useMemo(() => JSON.stringify(roofFacesOf(house, shown) ?? null), [house, shown])
  const geometry = useMemo(() => {
    const [supports, corners] = JSON.parse(under) as [number[] | null, (Vec2[] | null)[] | null]
    const walls = JSON.parse(faces) ?? undefined
    const made = builtOr(outlineFillGeometry(shown.nodes, shown.bulges, shown.baseOffset, top), () => roofGeometry(shown, top, false, supports ?? undefined, undefined, dormerFootprints(shown, walls), walls, corners ?? undefined))
    const style = drawnStyle(shown)
    const upright = style === 'flat' ? SLAB_TRIM : style === 'gable' || style === 'shed' || style === 'butterfly' ? GABLE_ENDS : null
    return upright === null || !made.getAttribute('uv') ? made : uprightFaceUVs(made, upright)
  }, [shown, top, under, faces])
  useEffect(() => () => geometry.dispose(), [geometry])
  const look = invalid ? 'invalid' : 'ghost'
  const { slab, slope, ends } = roofMaterialsFor(shown, look)
  return (
    <>
      <mesh name="held-roof" geometry={geometry} material={drawnStyle(shown) === 'flat' ? slab : [slope, ends]} raycast={noRaycast} renderOrder={1} />
      {shown.dormers?.length ? <RoofDormers roof={roof} shown={shown} top={top} faces={faces} inert look={look} /> : null}
    </>
  )
}

const RED = new MeshBasicMaterial({ color: COLOR_INVALID, transparent: true, opacity: INVALID_OPACITY, depthWrite: false, side: DoubleSide })

/** Where no roof of that style can be: its outline alone, in red. */
export function RefusedRoof({ outline, y }: { outline: { nodes: readonly Vec2[]; bulges: readonly number[] }; y: number }) {
  const { nodes, bulges } = outline
  const fill = useMemo(() => outlineFillGeometry(nodes, bulges, 0, y), [nodes, bulges, y])
  useEffect(() => () => fill.dispose(), [fill])
  const line = useMemo(() => roofLine(outline, y), [outline, y])
  return (
    <>
      <mesh name="refused-roof" geometry={fill} material={RED} raycast={noRaycast} />
      <Line points={line} color={COLOR_INVALID} lineWidth={2} raycast={noRaycast} />
    </>
  )
}
