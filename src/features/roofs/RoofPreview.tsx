// What the roof tool shows before there is a roof: the outline filled, red when it
// cannot become one, and a ghost of a gable or cone.
import { useEffect, useMemo } from 'react'
import { DoubleSide, MeshBasicMaterial } from 'three'
import { COLOR_INVALID, COLOR_POP } from '../../core/constants'
import type { RoofShape } from '../../core/types'
import { drawnStyle, outlineFillGeometry, roofGeometry } from './roofGeometry'
import { ghostRoofMaterials } from './roofMaterials'

const FILL_OPACITY = 0.22
const noRaycast = () => null

export function RoofPreview({ roof, invalid }: { roof: RoofShape; invalid: boolean }) {
  const fill = useMemo(() => outlineFillGeometry(roof.nodes, roof.bulges, roof.baseOffset), [roof])
  useEffect(() => () => fill.dispose(), [fill])
  const ghost = useMemo(() => (!invalid && drawnStyle(roof) !== 'flat' ? roofGeometry(roof) : null), [roof, invalid])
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
