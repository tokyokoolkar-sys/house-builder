// What is asked once it is known what a pointer event hits, and before anything hears of it. react-three-fiber takes one such question; here
// there may be several.
import { useThree, type EventManager } from '@react-three/fiber'
import { useEffect } from 'react'

export type HitFilter = NonNullable<EventManager<HTMLElement>['filter']>

const filters = new Set<HitFilter>()
const all: HitFilter = (hits, state) => [...filters].reduce((left, filter) => filter(left, state), hits)

/** Asks it for as long as it is mounted. `filter` is a constant. */
export function useHitFilter(filter: HitFilter): void {
  const setEvents = useThree((s) => s.setEvents)
  useEffect(() => {
    filters.add(filter)
    setEvents({ filter: all })
    return () => void filters.delete(filter)
  }, [setEvents, filter])
}
