// v57 (SPEC v57 rule 8): an opening in a floor that waits to be placed: the hole, dark, and its railing. The floor under it is still whole.
// Its place is its parent's, the storey's floor at y = 0.
import { useEffect, useMemo } from 'react'
import { MeshBasicMaterial } from 'three'
import { FLOOR_Y } from '../../core/constants'
import type { Void, Wall } from '../../core/types'
import { floorGeometry } from '../../features/floors/floorGeometry'
import { floorOutline } from '../../features/floors/floorOutline'
import { previewMaterial } from '../../features/floors/materials'
import { seeThrough, type Drawn } from '../../features/stairStyles/ghost'
import { heldVoidSite } from '../../features/stairStyles/layout'
import { StyledVoidRailing } from '../../features/stairStyles/StyledStair'
import { heldRuns } from '../../features/voids/railing'
import { RailingBars } from '../../features/voids/RailingMeshes'
import { surfaceMaterial } from '../../features/finishes/materials'

const noRaycast = () => null
const HOLE = new MeshBasicMaterial({ color: '#1d1a16', transparent: true, opacity: 0.6, depthWrite: false })
const LIFT = 0.006

/** `walls` are those of its storey that wait with it. */
export function HeldVoid({ shape, walls, invalid }: { shape: Void; walls: readonly Wall[]; invalid: boolean }) {
  const hole = useMemo(() => floorGeometry(floorOutline(shape), FLOOR_Y + LIFT), [shape])
  useEffect(() => () => hole.dispose(), [hole])
  const style = shape.railingStyle
  const rail = useMemo(() => JSON.stringify(style ? heldVoidSite(shape, walls) : heldRuns(shape, walls)), [shape, walls, style])
  const look: Drawn = invalid ? 'invalid' : 'ghost'
  return (
    <>
      <mesh name="held-void" geometry={hole} material={invalid ? previewMaterial(true) : HOLE} raycast={noRaycast} renderOrder={2} />
      {!shape.railing ? null : style ? (
        <StyledVoidRailing shape={shape} style={style} site={rail} pickable={false} look={look} />
      ) : (
        <RailingBars runs={rail} steel={surfaceMaterial('trim', shape.railingFinish, seeThrough(look))} pickable={false} owner={`void:${shape.id}`} look={look} />
      )}
    </>
  )
}
