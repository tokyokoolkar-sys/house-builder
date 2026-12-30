// v57: a stair in each look, in the hand, placed and refused, for its shaders to be made before the first one shows (bar/HandsAhead).
import { useState } from 'react'
import { stairClimb } from '../../core/levels'
import { useHouse } from '../../core/store'
import type { StairStyle } from '../../core/types'
import type { StairLook } from '../bar/pictures'
import { StairBody } from './StairParts'
import { shapedFor } from './stairEdit'
import { FIRST_STAIR, newStair } from './stairSettings'

/** Off the lot, where nothing of the house meets it. */
const AWAY = 1000
const LOOKS = ['ghost', 'solid', 'invalid'] as const

export function StairAhead({ look }: { look: StairLook }) {
  const [{ stair, height }] = useState(() => {
    const { doc } = useHouse.getState()
    const levelId = doc.levels[0].id
    const climb = stairClimb(doc, levelId)
    const style = look === 'plain' || look === 'spiral' ? undefined : (look as StairStyle)
    return { stair: newStair(doc, { id: 'ahead', levelId, at: { x: AWAY, z: AWAY }, dir: 0, width: FIRST_STAIR.width }, { ...shapedFor(FIRST_STAIR, look, climb), style }), height: climb }
  })
  // Without the light line: that is the held stair's alone, and one list for the whole page (GhostOutline).
  return LOOKS.map((drawn) => <StairBody key={drawn} stair={stair} height={height} base={0} look={drawn} />)
}
