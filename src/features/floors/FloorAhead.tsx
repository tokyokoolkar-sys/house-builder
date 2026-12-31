// v57 (SPEC v57 rule 56): a floor or a ground in the hand and as it stands, for its shaders to be made before the first one shows
// (bar/HandsAhead). An opening shows only marks.
import { DEFAULT_FINISH, NATURAL } from '../../core/finishes'
import type { FloorFinishKind } from '../../core/types'
import { useUI } from '../../core/ui'
import { WAITS, WAITS_WHOLE } from '../../scene/group/heldLook'
import { WornBoth } from '../finishes/FinishesAhead'
import { floorMaterial, waterMaterial } from './materials'

const isKind = (look: string | null): look is FloorFinishKind => look !== null && Object.hasOwn(NATURAL.floor, look)

export function FloorAhead({ look }: { look: string | null }) {
  const { height, sideFinish } = useUI((s) => s.floorSettings)
  if (!isKind(look)) return null
  const finish = DEFAULT_FINISH.floor(look)
  return (
    <>
      {look === 'glass' ? <mesh material={floorMaterial(finish)}><boxGeometry /></mesh> : <WornBoth family="floor" finish={finish} waits={WAITS} />}
      {height === 0 ? null : <WornBoth family="wall" finish={sideFinish} waits={WAITS_WHOLE} />}
      {look === 'water' ? <mesh material={waterMaterial}><boxGeometry /></mesh> : null}
    </>
  )
}
