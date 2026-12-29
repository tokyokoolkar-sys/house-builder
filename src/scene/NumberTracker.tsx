// v57 (SPEC v57 rule 15): moves and writes the numbers of the handles in the frame that is drawn, as BarTracker does the bar; the page is
// not drawn anew. After BarTracker, whose place it goes by.
import { flushSync, useFrame } from '@react-three/fiber'
import { useRef } from 'react'
import { inTheWay } from '../features/bar/barLayout'
import { createDragWatch } from './dragWatch'
import { endTyping, useNumbers } from './handleNumbers'
import { useHitFilter, type HitFilter } from './hitFilter'
import { placeAll } from './numberFrame'

/**
 * A press on a handle keeps the number that is being typed and pulls from there. So the typing ends between the two: after it is known which
 * handle the press is on, for the new size may move it from under the pointer, and before the handle hears of it, with that size.
 */
const typingFirst: HitFilter = (hits) => {
  endTyping(flushSync)
  return hits
}

export function NumberTracker() {
  useHitFilter(typingFirst)
  const dragged = useRef(createDragWatch())
  useFrame((state) => {
    const drag = dragged.current(state)
    if (useNumbers.getState().entries.length > 0) placeAll(state.camera, state.size, drag, inTheWay(), performance.now())
  })
  return null
}
