// v57 (SPEC v57 rule 56): a wall and a room in the hand and as they stand, for their shaders to be made before the first one shows
// (bar/HandsAhead).
import { DEFAULT_FINISH } from '../../core/finishes'
import { WAITS_WHOLE } from '../../scene/group/heldLook'
import { WornBoth, Worn } from '../finishes/FinishesAhead'
import { DEFAULT_ROOM } from '../rooms/roomFinish'

/** Every new one is in the same plaster (graph.newWall). */
export const WallAhead = () => <WornBoth family="wall" finish={DEFAULT_FINISH.wall()} waits={WAITS_WHOLE} />

/** Its walls, and the floor that comes with them. */
export function RoomAhead() {
  return (
    <>
      <WallAhead />
      <Worn family="floor" finish={DEFAULT_ROOM.floor} stands withPattern />
    </>
  )
}
