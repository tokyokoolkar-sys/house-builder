// v57 (SPEC v57 rule 56): a floor or a ground in the hand and as it stands, for its shaders to be made before the first one shows
// (bar/HandsAhead).
import { DEFAULT_FINISH, NATURAL } from '../../core/finishes'
import type { FloorFinishKind } from '../../core/types'
import { useUI } from '../../core/ui'
import { REFUSED_FLAT, WAITS, WAITS_WHOLE } from '../../scene/group/heldLook'
import { Worn, WornBoth } from '../finishes/FinishesAhead'
import { DEFAULT_ROOM } from '../rooms/roomFinish'
import { VoidAhead } from '../voids/VoidAhead'
import { floorMaterial, waterMaterial } from './materials'

const isKind = (look: string | null): look is FloorFinishKind => look !== null && Object.hasOwn(NATURAL.floor, look)

export function FloorAhead({ look }: { look: string | null }) {
  const sideFinish = useUI((s) => s.floorSettings.sideFinish)
  if (look?.startsWith('opening:')) return <VoidAhead round={look === 'opening:round'} />
  if (!isKind(look)) return null
  const finish = DEFAULT_FINISH.floor(look)
  return (
    <>
      {look === 'glass' ? <mesh material={floorMaterial(finish)}><boxGeometry /></mesh> : <WornBoth family="floor" finish={finish} waits={WAITS} />}
      <Worn family="floor" finish={finish} {...REFUSED_FLAT} />
      {/* The one thing it may not show: a flat one on the ground has no sides, but the storey can change once this is made. */}
      <WornBoth family="wall" finish={sideFinish} waits={WAITS_WHOLE} />
      {/* On an upper storey its slab's edge wears no side finish: a wall's paint, which is on the screen, or this. */}
      <Worn family="wall" finish={DEFAULT_ROOM.ceiling} stands />
      {look === 'water' ? <mesh material={waterMaterial}><boxGeometry /></mesh> : null}
    </>
  )
}
