// v57 (SPEC v57 rule 15): moves and writes the numbers of the handles in the frame that is drawn, as BarTracker does the bar; the page is
// not drawn anew. After BarTracker, whose place it goes by.
import { useFrame } from '@react-three/fiber'
import { useRef } from 'react'
import { inTheWay } from '../features/bar/barLayout'
import { createDragWatch } from './dragWatch'
import { useNumbers } from './handleNumbers'
import { placeAll } from './numberFrame'

export function NumberTracker() {
  const dragged = useRef(createDragWatch())
  useFrame((state) => {
    const drag = dragged.current(state)
    if (useNumbers.getState().entries.length > 0) placeAll(state.camera, state.size, drag, inTheWay(), performance.now())
  })
  return null
}
