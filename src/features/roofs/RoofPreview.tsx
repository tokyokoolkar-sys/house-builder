// What the roof tool shows before there is a roof: the outline filled, red when it
// cannot become one, and a ghost of a gable or cone.
import { useEffect, useMemo } from 'react'
import { DoubleSide, MeshBasicMaterial } from 'three'
import { COLOR_INVALID, COLOR_POP } from '../../core/constants'
import { useHouse } from '../../core/store'
import type { RoofShape } from '../../core/types'
import type { EdgeFace } from './edgeSupports'
import { roofFacesOf } from './roofEdges'
import { drawnStyle, outlineFillGeometry, roofGeometry } from './roofGeometry'
import { ghostRoofMaterials } from './roofMaterials'

const FILL_OPACITY = 0.22
const noRaycast = () => null

/** `top` is the level top the roof is drawn on. */
export function RoofPreview({ roof, invalid, top }: { roof: RoofShape; invalid: boolean; top: number }) {
  const fill = useMemo(() => outlineFillGeometry(roof.nodes, roof.bulges, roof.baseOffset, top), [roof, top])
  useEffect(() => () => fill.dispose(), [fill])
  // R2: the ghost stands on the faces of the walls under it, as the roof will (SPEC R2 rule P1), keyed by value.
  const faces = useHouse((s) => JSON.stringify(roofFacesOf(s.doc, roof) ?? null))
  const ghost = useMemo(
    () => (!invalid && drawnStyle(roof) !== 'flat' ? roofGeometry(roof, top, false, undefined, undefined, [], (JSON.parse(faces) as EdgeFace[] | null) ?? undefined) : null),
    [roof, invalid, top, faces],
  )
  useEffect(() => () => ghost?.dispose(), [ghost])
  const material = useMemo(
    () =>
      new MeshBasicMaterial({
        color: invalid ? COLOR_INVALID : COLOR_POP,
        transparent: true,
        opacity: FILL_OPACITY,
        depthWrite: false,
        side: DoubleSide,
      }),
    [invalid],
  )
  useEffect(() => () => material.dispose(), [material])
  const ghostMaterials = ghostRoofMaterials()
  return (
    <>
      <mesh geometry={fill} material={material} raycast={noRaycast} />
      {ghost ? <mesh geometry={ghost} material={[ghostMaterials.slope, ghostMaterials.ends]} raycast={noRaycast} /> : null}
    </>
  )
}
