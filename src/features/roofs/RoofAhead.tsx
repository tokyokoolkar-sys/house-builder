// v57: the roof in the hand, for its shaders to be made before it shows (bar/HandsAhead).
import type { RoofStyle } from '../../core/types'
import { WAITS_WHOLE } from '../../scene/group/heldLook'
import { WornBoth } from '../finishes/FinishesAhead'
import { newRoof } from './room'
import { toolChoices } from './toolChoices'

/** for its finishes, which are the same on every room */
const ANY_ROOM = { nodes: [[0, 0], [4, 0], [4, 4], [0, 4]].map(([x, z]) => ({ x, z })), bulges: [0, 0, 0, 0] }

/** In the finishes the next one of its style gets (roofMaterials says how it wears them). */
export function RoofAhead({ look }: { look: string | null }) {
  if (look === null) return null
  const style = look as RoofStyle
  const { slopes, ends } = newRoof('ahead', ANY_ROOM, { ...toolChoices(), style })
  const flat = style === 'flat'
  return (
    <>
      <WornBoth family="roof" finish={slopes} plain={!flat && slopes.kind === 'membrane'} waits={WAITS_WHOLE} />
      <WornBoth family="wall" finish={ends} doubleSided={!flat} waits={WAITS_WHOLE} />
    </>
  )
}
