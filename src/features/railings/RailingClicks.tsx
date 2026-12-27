import { useThree, type EventManager } from '@react-three/fiber'
import { useEffect } from 'react'
import { withRailing } from './nearMiss'

/** Has a click that just misses a railing answered as one on it (SPEC v55 rule 46): what the click hits is asked after it is known. */
export function RailingClicks() {
  const setEvents = useThree((s) => s.setEvents)
  useEffect(() => {
    const filter: EventManager<HTMLElement>['filter'] = (hits, { scene, camera, size, pointer, internal }) => {
      // Hovering asks for itself, once a frame (HoverTracker); R3F's own moves are only for what follows the pointer.
      if (internal.lastEvent.current?.type === 'pointermove') return hits
      return withRailing(hits, { scene, camera, width: size.width, height: size.height, x: ((pointer.x + 1) / 2) * size.width, y: ((1 - pointer.y) / 2) * size.height })
    }
    setEvents({ filter })
    return () => setEvents({ filter: undefined })
  }, [setEvents])
  return null
}
