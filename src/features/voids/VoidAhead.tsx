// v57 (SPEC v57 rule 56): the railing that comes round an opening cut in a floor, for its shaders to be made before it shows
// (bar/HandsAhead). In the hand an opening is only marks.
import { useState } from 'react'
import { surfaceMaterial } from '../finishes/materials'
import { heldVoidSite } from '../stairStyles/layout'
import { StyledVoidRailing } from '../stairStyles/StyledStair'
import { heldRuns } from './railing'
import { RailingBars } from './RailingMeshes'
import { circleVoid, newVoid } from './voidEdits'

const SIZE = 3
const MIDDLE = { x: 0, z: 0 }
const CORNERS = [[0, 0], [SIZE, 0], [SIZE, SIZE], [0, SIZE]].map(([x, z]) => ({ x, z }))

export function VoidAhead({ round }: { round: boolean }) {
  const [shape] = useState(() => {
    const { nodes, bulges } = circleVoid(MIDDLE, { x: SIZE / 2, z: 0 })
    return round ? newVoid('ahead', '', nodes, bulges) : newVoid('ahead', '', CORNERS)
  })
  const style = shape.railingStyle
  // As one that waits to be placed: no floor lies round it here, and without one it would have no railing.
  return style ? (
    <StyledVoidRailing shape={shape} style={style} site={JSON.stringify(heldVoidSite(shape, []))} pickable={false} />
  ) : (
    <RailingBars runs={JSON.stringify(heldRuns(shape, []))} steel={surfaceMaterial('trim', shape.railingFinish)} pickable={false} owner="void:ahead" />
  )
}
